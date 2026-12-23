const express = require("express");
const multer = require("multer");
const requireAuth = require("../middleware/requireAuth");
const avisos = require("../lib/avisosEspecialesStore");
const pendientes = require("../lib/placasPendientes");
const { generarAvisoEspecialAmbos, errorDeAvisoEspecial, TITULO } = require("../lib/generateAvisoEspecial");

const router = express.Router();
const TIPOS = ["image/png", "image/jpeg"];
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, TIPOS.includes(file.mimetype)),
});

// Genera feed + historias del aviso especial (texto libre + captura de radar/satélite).
// multipart/form-data: texto, emitidoEn ("AAAA-MM-DDTHH:mm", hora de Misiones), titulo, subtitulo, colorTitulo, colorTexto y colorEmision (opcionales: Amarillo, Naranja, Rojo, Verde o Blanco), imagen
// (JPG/PNG, opcional), fondo (opcional: "rayos" o el id de una foto del pronóstico) y vistaPrevia=true — o, para guardar la vista previa ya revisada,
// confirmarToken + texto + emitidoEn (sin imagen: no se vuelve a generar).
router.post("/avisos-especiales/generar", requireAuth, upload.single("imagen"), async (req, res) => {
  const { texto, emitidoEn, confirmarToken } = req.body || {};
  // Título de dos líneas y los tres colores, cada uno por su lado (opcionales; sin título va "AVISO ESPECIAL"; sin color, blanco).
  const titulo = req.body?.titulo || TITULO, subtitulo = req.body?.subtitulo || "";
  const colorTitulo = req.body?.colorTitulo || null, colorTexto = req.body?.colorTexto || null, colorEmision = req.body?.colorEmision || null;
  // Fondo: "rayos" (o vacío) o el número de una foto de las placas del pronóstico. La captura es opcional.
  const fondo = req.body?.fondo || null;
  // Ícono de la fila del texto (el fenómeno): uno de los de las alertas; sin elegir, el de tormentas.
  const icono = req.body?.icono || null;
  // Líneas extra con su ícono: JSON [{ icono, texto }] (viene en multipart, como texto).
  let lineas = null;
  if (req.body?.lineas) { try { lineas = JSON.parse(req.body.lineas); } catch { return res.status(400).json({ error: "Las líneas extra no son válidas." }); } }
  const error = errorDeAvisoEspecial({ texto, emitidoEn, titulo, subtitulo, colorTitulo, colorTexto, colorEmision, fondo, icono, lineas });
  if (error) return res.status(400).json({ error });
  try {
    await pendientes.resolver(req, res, {
      generar: () => generarAvisoEspecialAmbos({ texto, emitidoEn, titulo, subtitulo, colorTitulo, colorTexto, colorEmision, fondo, icono, lineas, imagen: req.file?.buffer || null }),
      guardar: (pngs) => avisos.crear({ texto, emitidoEn, titulo, subtitulo, nivel: colorTitulo, usuarioId: req.usuario.usuarioId, ...pngs }),
    });
  } catch (e) {
    if (!e.status) console.error(e);
    const status = [400, 503].includes(e.status) ? e.status : 500;
    res.status(status).json({ error: status === 500 ? "No se pudo generar el aviso especial." : e.message });
  }
});

// Miniatura (360 px de ancho) del fondo de rayos, para elegirlo en el asistente junto a las fotos del pronóstico; se arma una vez.
let miniaturaRayos;
router.get("/avisos-especiales/fondo-rayos.jpg", async (req, res) => {
  try {
    if (!miniaturaRayos) {
      const { createCanvas } = require("canvas");
      const { loadFondos } = require("../lib/generateAvisoEspecial");
      const img = (await loadFondos()).feed;
      const c = createCanvas(360, Math.round((360 * img.height) / img.width));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      miniaturaRayos = c.toBuffer("image/jpeg", { quality: 0.8 });
    }
    res.set("Cache-Control", "public, max-age=86400").type("jpeg").send(miniaturaRayos);
  } catch (e) { console.error(e); res.status(500).end(); }
});

// Para el histórico (todavía no se muestra en el panel).
router.get("/avisos-especiales/historial", requireAuth, async (req, res) => {
  try {
    res.json({ historial: await avisos.obtenerHistorial() });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

router.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    return res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: err.code === "LIMIT_FILE_SIZE" ? "La imagen supera los 15 MB." : "El archivo enviado no es válido." });
  }
  next(err);
});

module.exports = router;
