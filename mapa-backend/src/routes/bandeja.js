const express = require("express");
const multer = require("multer");
const requireAuth = require("../middleware/requireAuth");
const requireModulo = require("../middleware/requireModulo");
const bandeja = require("../lib/bandeja");

/**
 * Bandeja de correo de la casilla institucional (módulo «bandeja-correo»): una sola casilla (MAIL_FROM) que ven todos los usuarios con el
 * módulo. Leer, marcar leído, bajar adjuntos, responder y redactar. Los permisos de Microsoft se explican en lib/bandeja.js.
 */
const router = express.Router();
const guardia = [requireAuth, requireModulo("bandeja-correo")];
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: bandeja.MAX_ADJUNTO, files: 5, fields: 10 } });
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const MAX_DESTINATARIOS = 50;

const fallo = (res, e, donde) => {
  if (!e.status) console.error(`[bandeja ${donde}]`, e);
  const st = [400, 403, 404, 413, 502, 503].includes(e.status) ? e.status : 500;
  res.status(st).json({ error: st === 500 ? "No se pudo completar la operación." : e.message });
};
const accion = (req, texto) => console.log(`[bandeja] usuario ${req.usuario?.usuarioId ?? "?"}: ${texto}`);
const carpetaValida = (c) => bandeja.CARPETAS.some(([a]) => a === c) || bandeja.idValido(c);
const listaDe = (v) => {
  const l = (Array.isArray(v) ? v : String(v ?? "").split(/[,;\n]/)).map((x) => String(x).trim()).filter(Boolean);
  return [...new Set(l.map((x) => x.toLowerCase()))];
};
/** Las direcciones de «Para» / «Cc»: cada una tiene que ser un email. { lista } o { error }. */
function direcciones(v, nombre, obligatorio) {
  const l = listaDe(v);
  if (obligatorio && !l.length) return { error: `Falta el destinatario (${nombre}).` };
  if (l.length > MAX_DESTINATARIOS) return { error: `Hay demasiados destinatarios en «${nombre}» (hasta ${MAX_DESTINATARIOS}).` };
  const mala = l.find((x) => !EMAIL.test(x));
  return mala ? { error: `«${mala}» no es una dirección de correo válida.` } : { lista: l };
}
const disponible = (req, res, next) => (bandeja.disponible() ? next() : res.status(503).json({ error: "La bandeja necesita Microsoft 365 configurado en el servidor (MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET y MAIL_FROM)." }));
const idDe = (req, res, nombre = "id") => { const v = req.params[nombre]; if (!bandeja.idValido(v)) { res.status(400).json({ error: "El identificador no es válido." }); return null; } return v; };

router.get("/bandeja/estado", ...guardia, (req, res) => res.set("Cache-Control", "no-store").json({ disponible: bandeja.disponible(), remitente: bandeja.remitente() || null, simulada: bandeja.simulada() }));

router.get("/bandeja/carpetas", ...guardia, disponible, async (req, res) => {
  try { res.set("Cache-Control", "no-store").json({ carpetas: await bandeja.carpetas() }); } catch (e) { fallo(res, e, "carpetas"); }
});

// ?carpeta=inbox&q=texto&noLeidos=1&salto=0 → { mensajes, hayMas }
router.get("/bandeja/mensajes", ...guardia, disponible, async (req, res) => {
  const carpeta = String(req.query.carpeta || "inbox"), q = String(req.query.q || "").trim().slice(0, 100), salto = Number(req.query.salto || 0);
  if (!carpetaValida(carpeta)) return res.status(400).json({ error: "La carpeta no es válida." });
  if (!Number.isInteger(salto) || salto < 0 || salto > 5000) return res.status(400).json({ error: "La página no es válida." });
  try { res.set("Cache-Control", "no-store").json(await bandeja.mensajes({ carpeta, q, noLeidos: req.query.noLeidos === "1", salto })); } catch (e) { fallo(res, e, "mensajes"); }
});
router.get("/bandeja/mensajes/:id", ...guardia, disponible, async (req, res) => {
  const id = idDe(req, res); if (!id) return;
  try { res.set("Cache-Control", "no-store").json(await bandeja.mensaje(id)); } catch (e) { fallo(res, e, "mensaje"); }
});
router.patch("/bandeja/mensajes/:id", ...guardia, disponible, express.json(), async (req, res) => {
  const id = idDe(req, res); if (!id) return;
  if (typeof req.body?.leido !== "boolean") return res.status(400).json({ error: "Falta indicar si está leído." });
  try { await bandeja.marcar(id, req.body.leido); res.json({ ok: true }); } catch (e) { fallo(res, e, "marcar"); }
});
router.get("/bandeja/mensajes/:id/adjuntos/:adjId", ...guardia, disponible, async (req, res) => {
  const id = idDe(req, res), adjId = idDe(req, res, "adjId"); if (!id || !adjId) return;
  try {
    const a = await bandeja.adjunto(id, adjId);
    accion(req, `bajó el adjunto «${a.nombre}»`);
    res.set({ "Content-Type": a.tipo, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(a.nombre)}`, "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" }).send(a.buffer);
  } catch (e) { fallo(res, e, "adjunto"); }
});
router.post("/bandeja/mensajes/:id/responder", ...guardia, disponible, express.json(), async (req, res) => {
  const id = idDe(req, res); if (!id) return;
  const texto = typeof req.body?.texto === "string" ? req.body.texto.trim() : "";
  if (!texto) return res.status(400).json({ error: "Escribí la respuesta." });
  if (texto.length > 100_000) return res.status(400).json({ error: "La respuesta es demasiado larga." });
  try { await bandeja.responder(id, { texto, todos: req.body.todos === true }); accion(req, `respondió un mensaje${req.body.todos === true ? " (a todos)" : ""}`); res.json({ ok: true }); } catch (e) { fallo(res, e, "responder"); }
});
router.post("/bandeja/enviar", ...guardia, disponible, upload.array("archivos", 5), async (req, res) => {
  const para = direcciones(req.body?.para, "Para", true), cc = direcciones(req.body?.cc, "Cc", false);
  if (para.error || cc.error) return res.status(400).json({ error: para.error || cc.error });
  const asunto = String(req.body?.asunto || "").trim(), texto = String(req.body?.texto || "").trim();
  if (!asunto || asunto.length > 250) return res.status(400).json({ error: "Escribí el asunto (hasta 250 letras)." });
  if (!texto || texto.length > 100_000) return res.status(400).json({ error: "Escribí el mensaje." });
  const adjuntos = (req.files || []).map((f) => ({ nombre: String(f.originalname || "adjunto").slice(0, 150), tipo: f.mimetype || "application/octet-stream", buffer: f.buffer }));
  if (adjuntos.reduce((n, a) => n + a.buffer.length, 0) > bandeja.MAX_ADJUNTO) return res.status(413).json({ error: "Los adjuntos pasan de 20 MB." });
  try { await bandeja.enviar({ para: para.lista, cc: cc.lista, asunto, texto, adjuntos }); accion(req, `envió «${asunto}» a ${para.lista.length + cc.lista.length} destinatario(s)`); res.json({ ok: true }); } catch (e) { fallo(res, e, "enviar"); }
});
// Los errores de multer (archivo muy grande, demasiados archivos) como mensaje legible.
router.use("/bandeja", (err, req, res, next) => (err instanceof multer.MulterError ? res.status(413).json({ error: err.code === "LIMIT_FILE_SIZE" ? "Un adjunto pasa de 20 MB." : "Demasiados adjuntos (hasta 5)." }) : next(err)));

module.exports = router;
