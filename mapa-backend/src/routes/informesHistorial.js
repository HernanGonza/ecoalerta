const express = require("express");
const requireAuth = require("../middleware/requireAuth");
const requireModulo = require("../middleware/requireModulo");
const informes = require("../lib/informesPronosticoStore");
const { generarInformePdf } = require("../lib/informePronosticoPdf");

/**
 * Historial de informes meteorológicos (módulo «historial-informes», sólo lectura): todos los informes de «Previsión del tiempo» que se hicieron,
 * por rango de fecha de trabajo, y el detalle de cada uno. Los informes del domingo (desactivados) también figuran.
 */
const router = express.Router();
const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const DIAS_POR_DEFECTO = 31;
const MAX_DIAS = 3660;
const AR = "America/Argentina/Buenos_Aires";
const hoyART = () => new Intl.DateTimeFormat("en-CA", { timeZone: AR }).format(new Date());
const sumar = (f, n) => new Date(Date.parse(`${f}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const fechaValida = (f) => RE_FECHA.test(f) && !Number.isNaN(Date.parse(`${f}T12:00:00Z`)) && new Date(`${f}T12:00:00Z`).toISOString().slice(0, 10) === f;
const idDe = (req) => (/^\d{1,12}$/.test(req.params.id) ? Number(req.params.id) : null);
const fallo = (res, e, donde) => { console.error(`[historial-informes ${donde}]`, e); res.status(500).json({ error: "No se pudo completar la operación." }); };
const guardia = [requireAuth, requireModulo("historial-informes")];

// Los informes de un rango de fechas (por defecto, el último mes). Liviano: sin el contenido completo.
router.get("/informes-historial", ...guardia, async (req, res) => {
  const hasta = req.query.hasta || hoyART(), desde = req.query.desde || sumar(hasta, -(DIAS_POR_DEFECTO - 1));
  if (!fechaValida(String(desde)) || !fechaValida(String(hasta))) return res.status(400).json({ error: "Las fechas no son válidas." });
  if (desde > hasta) return res.status(400).json({ error: "La fecha «desde» es posterior a «hasta»." });
  if (Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`) > MAX_DIAS * 86400000) return res.status(400).json({ error: "El rango es demasiado largo." });
  try { res.set("Cache-Control", "no-store").json({ desde, hasta, informes: await informes.historial({ desde, hasta }) }); } catch (e) { fallo(res, e, "listar"); }
});

// Un informe completo (borrador + lo que le pasó).
router.get("/informes-historial/:id", ...guardia, async (req, res) => {
  const id = idDe(req);
  if (id == null) return res.status(400).json({ error: "Id inválido." });
  try {
    const informe = await informes.obtener(id);
    if (!informe) return res.status(404).json({ error: "Ese informe ya no existe." });
    res.set("Cache-Control", "no-store").json(informe);
  } catch (e) { fallo(res, e, "obtener"); }
});

// El PDF del informe, tal como salió.
router.get("/informes-historial/:id/pdf", ...guardia, async (req, res) => {
  const id = idDe(req);
  if (id == null) return res.status(400).json({ error: "Id inválido." });
  try {
    const informe = await informes.obtener(id);
    if (!informe) return res.status(404).json({ error: "Ese informe ya no existe." });
    const pdf = await generarInformePdf(informe.borrador);
    res.set({ "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="PREVISION DEL TIEMPO ${informe.fecha}.pdf"`, "Cache-Control": "no-store" }).send(pdf);
  } catch (e) { fallo(res, e, "pdf"); }
});

module.exports = router;
