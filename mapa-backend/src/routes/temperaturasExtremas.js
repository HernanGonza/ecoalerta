const express = require('express');
const requireAuth = require('../middleware/requireAuth');
const { DEPARTAMENTOS_GEOJSON_PATH, loadDepartamentos } = require('../lib/departamentos');
const { tipos, categorias, NIVELES_ALERTA, errorDeTipo, errorDeZonas, normalizarZonas } = require('../lib/temperaturasExtremas');
const s = require('../lib/temperaturasExtremasStore');
const { errorDeTramos, normalizarTramos } = require('../lib/tramosAlerta');
const placas = require('../lib/placasExtremasStore');
const gen = require('../lib/generatePlacasExtremas');
const router = express.Router();

/**
 * «Alertas por temperaturas extremas» (calor o frío): mismas rutas que alertas-meteorologicas.js pero bajo
 * /alertas-temperaturas-extremas, contra sus propias tablas (temperaturasExtremasStore). Una alerta es de un solo
 * tipo (calor | frio). Sin SMN: se cargan a mano.
 */
const P = '/alertas-temperaturas-extremas';
const idDe = (req) => Number(req.params.id);
const idMalo = (id) => !Number.isInteger(id) || id <= 0;
const ids = () => new Set(loadDepartamentos().map((d) => String(d.id)));
// Todo verde no es una alerta: para sacarla se despublica.
const todoVerde = (zonas) => zonas.every((z) => !z.categoria || ['Verde', 'Gris'].includes(z.categoria));

router.get(`${P}/catalogo`, (req, res) => {
  const { TAMANO_PERIODO_PREDETERMINADO, TAMANO_PERIODO_MIN, TAMANO_PERIODO_MAX, MAX_PERIODO } = require('../lib/generateAlertaMap');
  res.json({ departamentos: loadDepartamentos(), tipos, categorias, niveles: NIVELES_ALERTA, tamanoPeriodo: { predeterminado: TAMANO_PERIODO_PREDETERMINADO, min: TAMANO_PERIODO_MIN, max: TAMANO_PERIODO_MAX }, maxPeriodo: MAX_PERIODO });
});
router.get(`${P}/geojson`, (req, res) => { res.set('Cache-Control', 'public,max-age=604800'); res.sendFile(DEPARTAMENTOS_GEOJSON_PATH); });
router.get(`${P}/actual`, async (req, res) => {
  try { res.set('Cache-Control', 'no-store').json(await s.actual() || {}); } catch (e) { console.error(e); res.status(503).json({ error: 'No se pudo leer la publicación.' }); }
});

// Publica el mapa en el embebido, para `periodo` y hasta `vigenteHasta`. `reemplazar`: ids de vigentes que ésta reemplaza.
// `enFilaDe`: id de una vigente (o en fila); ésta aparece recién cuando aquélla vence o se despublica.
router.post(`${P}/publicar`, requireAuth, express.json({ limit: '100kb' }), async (req, res) => {
  const { tipo, zonas, vigenteHasta, periodo, reemplazar = [], enFilaDe = null, tramos = null, inicio = null } = req.body || {};
  const errorInicio = inicio == null ? null
    : (Number.isNaN(Date.parse(inicio)) || Date.parse(inicio) >= Date.parse(vigenteHasta) ? 'El inicio de la vigencia tiene que ser anterior al fin.'
      : (Date.parse(inicio) > Date.now() + s.MAX_DIAS_EN_FILA * 24 * 3600 * 1000 ? `El inicio no puede superar los ${s.MAX_DIAS_EN_FILA} días.` : null));
  const error = errorInicio || errorDeTipo(tipo) || errorDeZonas(zonas)
    || (Array.isArray(zonas) && todoVerde(zonas) ? 'Marcá al menos un departamento en amarillo, naranja o rojo.' : null)
    || s.errorDePublicacion({ tipo, vigenteHasta, periodo, reemplazar, enFilaDe })
    || (tramos ? errorDeTramos(tramos, ids(), vigenteHasta) : null);
  if (error) return res.status(400).json({ error });
  try {
    res.json(await s.publicar(tipo, normalizarZonas(zonas), req.usuario.usuarioId, { vigenteHasta, periodo, reemplazar, enFilaDe, tramos: tramos ? normalizarTramos(tramos) : {}, inicio: inicio || null }));
  } catch (e) {
    if (e.status === 409) return res.status(409).json({ error: e.message });
    console.error(e); res.status(e.status === 503 ? 503 : 500).json({ error: e.status === 503 ? e.message : 'No se pudo publicar.' });
  }
});
// Público: las publicaciones vigentes (lo que muestra el embebido). [] = ninguna.
router.get(`${P}/vigentes`, async (req, res) => {
  try { res.set('Cache-Control', 'no-store').json({ publicaciones: await s.vigentes() }); } catch (e) { console.error(e); res.status(503).json({ error: 'No se pudieron leer las alertas vigentes.' }); }
});
// Panel: las vigentes y las que esperan en fila, cada una con sus placas.
router.get(`${P}/pendientes`, requireAuth, async (req, res) => {
  try {
    const { vigentes, enFila } = await s.pendientes();
    const placasDe = await placas.dePublicaciones([...vigentes, ...enFila].map((x) => x.id)).catch((e) => { console.error(e); return {}; });
    const conPlacas = (x) => ({ ...x, placas: placasDe[x.id] || [] });
    res.set('Cache-Control', 'no-store').json({ vigentes: vigentes.map(conPlacas), enFila: enFila.map(conPlacas) });
  } catch (e) { console.error(e); res.status(503).json({ error: 'No se pudieron leer las alertas publicadas.' }); }
});
// Fija una publicada (o en fila) en el embebido. id null = automático.
router.post(`${P}/fijada`, requireAuth, express.json(), async (req, res) => {
  const id = req.body?.id;
  if (id !== null && (!Number.isInteger(id) || id <= 0)) return res.status(400).json({ error: 'Id inválido.' });
  try { await s.fijar(id, req.usuario.usuarioId); res.json({ ok: true }); }
  catch (e) { if (!e.status) console.error(e); const st = [404, 503].includes(e.status) ? e.status : 500; res.status(st).json({ error: st === 500 ? 'No se pudo cambiar lo que se ve en el mapa público.' : e.message }); }
});

// Acciones sobre una publicada: cada una responde {ok:true} y traduce los errores 400/404 de su store.
const accion = (nombre, limite, fn, falla) => router.post(`${P}/publicaciones/:id/${nombre}`, requireAuth, express.json({ limit: limite }), async (req, res) => {
  const id = idDe(req);
  if (idMalo(id)) return res.status(400).json({ error: 'Id inválido.' });
  try { await fn(id, req); res.json({ ok: true }); }
  catch (e) { if (!e.status) console.error(e); const st = [400, 404].includes(e.status) ? e.status : 500; res.status(st).json({ error: st === 500 ? falla : e.message }); }
});
accion('vigencia', '100kb', (id, req) => s.cambiarVigencia(id, req.body?.vigenteHasta, req.usuario.usuarioId), 'No se pudo cambiar la vigencia.');
accion('leyenda', '100kb', (id, req) => s.cambiarLeyenda(id, req.body?.periodo, req.usuario.usuarioId), 'No se pudo cambiar la leyenda.');
accion('leyendas', '100kb', (id, req) => s.cambiarLeyendas(id, req.body?.leyendas, req.usuario.usuarioId), 'No se pudo cambiar las leyendas.');
accion('tramos', '100kb', (id, req) => s.cambiarTramos(id, req.body?.tramos, req.usuario.usuarioId), 'No se pudieron guardar las vigencias.');
accion('mapa', '100kb', async (id, req) => {
  const zonas = req.body?.zonas;
  const error = errorDeZonas(zonas) || (todoVerde(zonas) ? 'Todo verde no es una alerta: para sacarla usá «Despublicar».' : null);
  if (error) throw Object.assign(new Error(error), { status: 400 });
  await s.cambiarMapa(id, normalizarZonas(zonas), req.usuario.usuarioId);
}, 'No se pudo guardar el mapa.');

// Placas de una alerta publicada (mapa, vigencia, recomendaciones, aviso, nivel): vista previa y después confirmar.
router.post(`${P}/publicaciones/:id/placas`, requireAuth, express.json({ limit: '4mb' }), async (req, res) => {
  const id = idDe(req);
  if (idMalo(id)) return res.status(400).json({ error: 'Id inválido.' });
  const { tipo, nivel, datos, reemplaza = null } = req.body || {};
  try {
    const { vigentes, enFila } = await s.pendientes();
    const alerta = [...vigentes, ...enFila].find((x) => x.id === id);
    if (!alerta) return res.status(404).json({ error: 'Esa alerta ya no está publicada.' });
    const error = gen.errorDePlaca({ alerta: alerta.tipo, tipo, nivel, datos }) || (reemplaza !== null && (!Number.isInteger(reemplaza) || reemplaza <= 0) ? 'Placa a editar inválida.' : null);
    if (error) return res.status(400).json({ error });
    const placa = gen.normalizarPlaca({ alerta: alerta.tipo, tipo, nivel, datos });
    await require('../lib/placasPendientes').resolver(req, res, {
      generar: () => gen.generarAmbos({ alerta: alerta.tipo, ...placa }),
      guardar: (pngs) => reemplaza
        ? placas.reemplazar({ id: reemplaza, publicacionId: id, ...placa, usuarioId: req.usuario.usuarioId, ...pngs })
        : placas.crear({ publicacionId: id, ...placa, usuarioId: req.usuario.usuarioId, ...pngs }),
    });
  } catch (e) { if (!e.status) console.error(e); const st = [400, 404, 503].includes(e.status) ? e.status : 500; res.status(st).json({ error: st === 500 ? 'No se pudo generar la placa.' : e.message }); }
});
// Historial de una alerta.
router.get(`${P}/publicaciones/:id/eventos`, requireAuth, async (req, res) => {
  const id = idDe(req);
  if (idMalo(id)) return res.status(400).json({ error: 'Id inválido.' });
  try { res.set('Cache-Control', 'no-store').json({ eventos: await s.eventos(id) }); } catch (e) { console.error(e); res.status(500).json({ error: 'No se pudo leer el historial.' }); }
});
// Saca una placa de la tarjeta (queda en la base). No la borra de las redes.
router.delete(`${P}/placas/:id`, requireAuth, async (req, res) => {
  const id = idDe(req);
  if (idMalo(id)) return res.status(400).json({ error: 'Id inválido.' });
  try { await placas.eliminar(id, req.usuario.usuarioId); res.json({ ok: true }); }
  catch (e) { if (!e.status) console.error(e); const st = [404, 503].includes(e.status) ? e.status : 500; res.status(st).json({ error: st === 500 ? 'No se pudo eliminar la placa.' : e.message }); }
});
// Con qué arrancar cada placa: lo último que se usó en alertas del mismo tipo y las recomendaciones de ese tipo.
router.get(`${P}/placas/ultimos`, requireAuth, async (req, res) => {
  const alerta = req.query.tipo;
  if (errorDeTipo(alerta)) return res.status(400).json({ error: 'Falta el tipo de alerta (calor o frio).' });
  const ultimos = await placas.ultimosDatos(alerta).catch((e) => { console.error(e); return {}; });
  res.set('Cache-Control', 'no-store').json({ ultimos, recomendaciones: gen.RECOMENDACIONES_PREDETERMINADAS[alerta], iconos: gen.ICONOS, limites: gen.LIMITES });
});
// Borra la alerta del todo (una hecha sin querer): ella, sus placas y su historial.
router.delete(`${P}/publicaciones/:id`, requireAuth, async (req, res) => {
  const id = idDe(req);
  if (idMalo(id)) return res.status(400).json({ error: 'Id inválido.' });
  try { await s.eliminar(id); res.json({ ok: true }); } catch (e) { if (!e.status) console.error(e); res.status(e.status === 404 ? 404 : 500).json({ error: e.status === 404 ? e.message : 'No se pudo borrar la alerta.' }); }
});
router.post(`${P}/publicaciones/:id/despublicar`, requireAuth, async (req, res) => {
  const id = idDe(req);
  if (idMalo(id)) return res.status(400).json({ error: 'Id inválido.' });
  try { await s.despublicar(id, req.usuario.usuarioId); res.json({ ok: true }); } catch (e) { if (!e.status) console.error(e); res.status(e.status === 404 ? 404 : 500).json({ error: e.status === 404 ? e.message : 'No se pudo despublicar.' }); }
});
router.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'El contenido enviado es demasiado grande.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'El contenido enviado no es válido.' });
  next(err);
});
module.exports = router;
