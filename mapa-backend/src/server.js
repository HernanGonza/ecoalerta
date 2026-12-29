// Carga .env / .env.local en desarrollo. En producción (Render) las
// variables se inyectan directo y estos archivos no existen.
require("dotenv").config({ path: [".env.local", ".env"], quiet: true });

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const compression = require("compression");
const path = require("path");

const pronosticoRouter = require("./routes/pronostico");
const authRouter = require("./routes/auth");
const incendiosRouter = require("./routes/incendios");
const riesgoIncendiosRouter = require("./routes/riesgoIncendios");
const alertasMeteorologicasRouter = require("./routes/alertasMeteorologicas");
const avisosCortoPlazoRouter = require("./routes/avisosCortoPlazo");
const redesRouter = require("./routes/redes");
const placasRouter = require("./routes/placas");
const historicoRouter = require("./routes/historico");
const store = require("./lib/store");

const app = express();
// Compose expone únicamente Caddy; el backend recibe un salto de proxy.
// Fuera de ese despliegue la confianza sigue desactivada por defecto.
if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
const PORT = process.env.PORT || 3000;

// Cabeceras de seguridad estándar (helmet), con dos excepciones a
// propósito: /embed y sus hermanas se abren en un <iframe> de OTRO origen
// (el sitio del ministerio) — frameguard/CORP por defecto lo bloquearían.
app.use(
  helmet({
    contentSecurityPolicy: false, // el CSP lo define el front (Vite/Caddy); acá solo hay JSON + estáticos
    frameguard: false, // embebido a propósito en un origen ajeno
    crossOriginResourcePolicy: { policy: "cross-origin" }, // /materiales y /glyphs los consume el front en otro origen
    crossOriginEmbedderPolicy: false,
  })
);

// El front (React) vive en otro origen (Vercel), y el iframe del
// ministerio es otro origen más. `CORS_ORIGIN` (coma-separado) restringe
// a esos dominios en producción; sin la variable, se permite cualquiera
// (cómodo para desarrollo y para la demo). `credentials: true` para que
// el cookie de sesión viaje en los fetch cross-origin del panel.
const corsOrigin = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(",").map((s) => s.trim())
  : true;
app.use(cors({ origin: corsOrigin, credentials: true }));
// Los GeoJSON (mundo, provincias, rótulos) pesan MB en texto plano; con
// gzip bajan ~4x y el mapa carga mucho más rápido.
app.use(compression());

app.get("/health", (req, res) => res.json({ ok: true }));

// Estáticos con cache larga (no cambian entre deploys).
const estatico = express.static;
const unAnio = { maxAge: "365d", immutable: true };

// Basemap + íconos: /materiales/basemap.png, /materiales/imgs/nublado.png
app.use("/materiales", estatico(path.join(__dirname, "..", "data", "materiales"), unAnio));

// Glyphs (PBF) para los rótulos del mapa — /glyphs/{fontstack}/{range}.pbf
app.use("/glyphs", estatico(path.join(__dirname, "..", "data", "glyphs"), unAnio));

app.use("/api", authRouter);
app.use("/api", require("./routes/portal"));
if (process.env.INFORME_MUESTRA) app.use("/api", require("./routes/informeMuestra"));
app.use("/api", pronosticoRouter);
app.use("/api", incendiosRouter);
app.use("/api", riesgoIncendiosRouter);
app.use("/api", alertasMeteorologicasRouter);
app.use("/api", require("./routes/temperaturasExtremas"));
app.use("/api", avisosCortoPlazoRouter);
app.use("/api", require("./routes/avisosEspeciales"));
app.use("/api", require("./routes/placasPrecipitaciones"));
app.use("/api", redesRouter);
app.use("/api", placasRouter);
app.use("/api", historicoRouter);
app.use("/api", require("./routes/smn"));
app.use("/api", require("./routes/cuencas"));
app.use("/api", require("./routes/correo"));
app.use("/api", require("./routes/transmision"));
app.use("/api", require("./routes/tv"));
app.use("/api", require("./routes/sol"));
app.use("/api", require("./routes/precipitaciones"));
app.use("/api", require("./routes/ensamble"));
app.use("/api", require("./routes/arroyos"));
app.use("/api", require("./routes/informesPronostico"));
app.use("/api", require("./routes/informesHistorial"));
app.use("/api", require("./routes/bandeja"));
app.use("/api", require("./routes/informeMensual"));
app.use("/api", require("./routes/notificaciones"));

// Prepara la conexión a la base (si hay DATABASE_URL) antes de escuchar.
store
  .init()
  .catch((err) => console.error("[store] no se pudo inicializar:", err.message))
  .finally(() => {
    app.listen(PORT, () => {
      console.log(`Servidor escuchando en http://localhost:${PORT}`);
      if (process.env.SMN_SYNC_ENABLED !== "false") {
        import("./lib/smn/service.mjs").then(({ iniciar }) => iniciar()).catch(err => console.error("[SMN inicio]", err.message));
      }
      if (process.env.CUENCAS_SYNC_ENABLED !== "false") {
        require("./lib/cuencas/service").iniciar();
      }
      if (process.env.RIESGO_INCENDIOS_SYNC_ENABLED !== "false" && process.env.DATABASE_URL) {
        require("./lib/riesgoIncendiosIndiceService").iniciar();
      }
      // Ensamble: cada 10 minutos mira si algún modelo tiene una corrida nueva (Open-Meteo, WRF-SMN) y la guarda en la base.
      if (process.env.ENSAMBLE_SYNC_ENABLED !== "false") require("./lib/ensamble").iniciarDescargas();
      console.log(
        process.env.DATABASE_URL
          ? "[store] persistencia: Postgres"
          : "[store] persistencia: archivo en disco (sin DATABASE_URL)"
      );
    });
  });
