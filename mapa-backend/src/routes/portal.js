/**
 * Ingreso desde ECOportal. El portal solo dice quién es (correo); entra quien ya tiene un usuario acá
 * (`alerta_temprana.usuarios`), con su rol y sus módulos de siempre. No crea usuarios.
 *
 *   PORTAL_URL    dirección de ECOportal; sin ella esta puerta está apagada
 *   SSO_ISSUER    emisor de los pases (por defecto PORTAL_URL)
 *   SSO_JWKS_URL  claves públicas (por defecto <SSO_ISSUER>/.well-known/jwks.json)
 *   SSO_AUDIENCE  id de este sistema en el portal (por defecto alertatemprana)
 */
const express = require("express");
const auth = require("../lib/auth");
const store = require("../lib/store");
const { setCookieSesion } = require("./auth");

const env = (k) => (process.env[k] || "").trim().replace(/\/+$/, "");

let tablaLista = null;
/** Cada pase de ingreso sirve una sola vez. */
const jtiStore = {
  async marcarUsado(jti, expira, ahora) {
    await auth.init();
    const pool = store.getPool();
    tablaLista ||= pool
      .query("CREATE TABLE IF NOT EXISTS sso_jti (jti text PRIMARY KEY, expira bigint NOT NULL)")
      .catch((error) => { tablaLista = null; throw error; });
    await tablaLista;
    await pool.query("DELETE FROM sso_jti WHERE expira < $1", [ahora - 120]);
    const r = await pool.query("INSERT INTO sso_jti (jti, expira) VALUES ($1, $2) ON CONFLICT DO NOTHING", [jti, Math.ceil(expira)]);
    return r.rowCount === 1;
  },
};

/** El usuario de ese correo; ninguno o más de uno es "sin acceso". */
async function buscarUsuarioPorCorreo(email) {
  await auth.init();
  const pool = store.getPool();
  if (!pool) throw new Error("Falta DATABASE_URL");
  const { rows } = await pool.query(
    `SELECT u.id, u.email, r.nombre AS rol FROM usuarios u JOIN roles r ON r.id = u.rol_id WHERE lower(u.email) = $1`,
    [email]
  );
  return rows.length === 1 ? { ...rows[0], activo: true } : null;
}

async function crearRutas(portalUrl) {
  const { crearVerificador, crearRutasSSO } = await import("../lib/sso-kit/index.js");
  const issuer = env("SSO_ISSUER") || portalUrl;
  const verificar = crearVerificador({
    issuer,
    audience: env("SSO_AUDIENCE") || "alertatemprana",
    jwksUrl: env("SSO_JWKS_URL") || `${issuer}/.well-known/jwks.json`,
    permitirHttp: process.env.NODE_ENV !== "production",
    jtiStore,
    buscarUsuarioPorCorreo,
  });
  return crearRutasSSO({
    verificar,
    portalUrl,
    inicioUrl: env("SSO_INICIO_URL") || "/panel",
    async abrirSesion(_req, res, usuario) {
      const sesion = await auth.crearSesion(usuario.id);
      if (!sesion) throw new Error("sin sesión");
      setCookieSesion(res, sesion.token, sesion.expiraEn);
    },
    alFallar: (i) => console.warn(`[portal] /sso/${i.ruta}: ${i.motivo}`),
  });
}

const router = express.Router();
let rutas = null;
// GET /api/sso/acceso y POST /api/sso/login
router.use(async (req, res, next) => {
  const portalUrl = env("PORTAL_URL");
  if (!portalUrl || !/^\/sso\/(acceso|login)\/?$/.test(req.path)) return next();
  try {
    rutas ||= crearRutas(portalUrl).catch((error) => { rutas = null; throw error; });
    (await rutas)(req, res, next);
  } catch (error) {
    console.error("[portal]", error.message);
    res.status(503).json({ error: "El ingreso desde el portal no está disponible." });
  }
});

module.exports = router;
