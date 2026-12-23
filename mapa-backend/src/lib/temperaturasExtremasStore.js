const store = require("./store");
const auth = require("./auth");
const departamentosStore = require("./departamentosStore");
const { errorDeVigencia } = require("./avisosCortoPlazoStore");
const { zonasEn, iconosEn, errorDeTramos, normalizarTramos, publicarDesde } = require("./tramosAlerta");
const { iconosDeTipo, errorDeTipo } = require("./temperaturasExtremas");

/**
 * Publicación del mapa manual de «Alertas por temperaturas extremas» (calor o frío): el que alimenta
 * `/embed/alertas-temperaturas-extremas`. Es el mismo modelo que las alertas meteorológicas
 * (alertasMeteorologicasStore.js: fila, programadas, vigencias por departamento, fijar, leyendas, historial),
 * pero en tablas propias para tenerlas separadas:
 *   - temp_extremas_publicaciones           (quién, cuándo, tipo calor/frío, vigencia…)
 *   - temp_extremas_publicacion_departamentos (nivel por departamento)
 *   - temp_extremas_eventos                  (historial)
 * Una alerta es de un solo tipo; su ícono (sol o copo) sale del tipo y del nivel más alto del mapa, así que no
 * se guarda aparte. Sin `DATABASE_URL` no hay dónde guardar: lo público devuelve vacío y escribir da 503.
 */

let initPromise;

async function init() {
  if (!store.usaPostgres()) return;
  if (initPromise) return initPromise;
  await store.init();
  await Promise.all([auth.init(), departamentosStore.init()]);
  const p = store.getPool();
  initPromise = p
    .query(
      `CREATE TABLE IF NOT EXISTS temp_extremas_publicaciones (
         id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
         publicado_en   timestamptz NOT NULL DEFAULT now(),
         usuario_id     bigint REFERENCES usuarios(id),
         tipo           text NOT NULL CHECK (tipo IN ('calor','frio')),
         vigente_hasta  timestamptz,
         periodo        text,
         -- Leyenda por nivel que se lee al tocar un departamento en el mapa público: { "Naranja": "…" }.
         leyendas       jsonb,
         -- Vigencias individuales: { "<departamento>": [{ categoria, hasta }] } (ver tramosAlerta.js).
         tramos         jsonb,
         -- En fila: no aparece hasta que deja de estar vigente la publicación en_fila_de.
         en_fila_de     bigint REFERENCES temp_extremas_publicaciones(id),
         -- Fijada a mano: mientras esté vigente, el embebido muestra sólo ésta.
         fijada         boolean NOT NULL DEFAULT false,
         actualizada_en timestamptz,
         visible_desde  timestamptz,
         -- Programada: no aparece hasta esta hora (12 h antes de que entre en vigencia).
         publicar_desde timestamptz,
         vigente_desde  timestamptz
       );
       CREATE TABLE IF NOT EXISTS temp_extremas_publicacion_departamentos (
         publicacion_id  bigint NOT NULL REFERENCES temp_extremas_publicaciones(id) ON DELETE CASCADE,
         departamento_id text NOT NULL REFERENCES departamentos(id),
         categoria       text NOT NULL,
         PRIMARY KEY (publicacion_id, departamento_id)
       );
       CREATE TABLE IF NOT EXISTS temp_extremas_eventos (
         id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
         publicacion_id bigint NOT NULL REFERENCES temp_extremas_publicaciones(id),
         evento         text NOT NULL,
         detalle        jsonb NOT NULL DEFAULT '{}'::jsonb,
         usuario_id     bigint REFERENCES usuarios(id),
         en             timestamptz NOT NULL DEFAULT now()
       );
       CREATE INDEX IF NOT EXISTS temp_extremas_eventos_pub_idx ON temp_extremas_eventos (publicacion_id, en)`
    )
    .then(() => console.log("[temperaturasExtremasStore] Postgres listo (tablas temp_extremas_*)"))
    .catch((e) => {
      initPromise = null;
      throw e;
    });
  return initPromise;
}

const sinBase = () => Object.assign(new Error("No hay base de datos disponible."), { status: 503 });
const pool = () => { const p = store.getPool(); if (!p) throw sinBase(); return p; };

const MAX_PERIODO_PUBLICACION = 120;
// Las que van en fila pueden ser para dentro de unos días (ej.: la del domingo).
const MAX_DIAS_EN_FILA = 7;
function errorDePublicacion({ tipo, vigenteHasta, periodo, reemplazar = [], enFilaDe = null }) {
  const errorTipo = errorDeTipo(tipo);
  if (errorTipo) return errorTipo;
  if (typeof periodo !== "string" || !periodo.trim() || periodo.length > MAX_PERIODO_PUBLICACION) return `Escribí para cuándo es la alerta (hasta ${MAX_PERIODO_PUBLICACION} caracteres).`;
  if (!Array.isArray(reemplazar) || reemplazar.some((id) => !Number.isInteger(id) || id <= 0)) return "Publicaciones a reemplazar inválidas.";
  if (enFilaDe == null) return errorDeVigencia(vigenteHasta);
  if (!Number.isInteger(enFilaDe) || enFilaDe <= 0) return "Alerta de la fila inválida.";
  if (reemplazar.length) return "Una alerta en fila no reemplaza a otras.";
  const t = Date.parse(vigenteHasta);
  if (typeof vigenteHasta !== "string" || Number.isNaN(t)) return "Elegí hasta cuándo está vigente la alerta.";
  if (t <= Date.now()) return "La vigencia tiene que ser una fecha y hora futura.";
  if (t > Date.now() + MAX_DIAS_EN_FILA * 24 * 3600 * 1000) return `La vigencia no puede superar los ${MAX_DIAS_EN_FILA} días.`;
  return null;
}

/**
 * Publica el mapa hasta `vigenteHasta` (se saca solo después). `reemplazar`: ids de publicaciones vigentes que ésta
 * reemplaza (se despublican en la misma transacción); las que estaban en fila detrás de una reemplazada pasan a esperar a
 * ésta. `enFilaDe`: id de una publicación todavía vigente (o en fila); ésta aparece recién cuando aquélla deja de estar vigente.
 */
async function publicar(tipo, zonas, usuarioId = null, { vigenteHasta, periodo, reemplazar = [], enFilaDe = null, tramos = {}, inicio = null } = {}) {
  await init();
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    // Si empieza en más de 12 h, queda en cola y aparece sola 12 h antes de entrar en vigencia.
    const programada = enFilaDe == null ? publicarDesde(zonas, tramos, Date.now(), inicio) : null;
    if (enFilaDe != null) {
      const { rowCount } = await client.query(`SELECT 1 FROM temp_extremas_publicaciones WHERE id = $1 AND vigente_hasta > now()`, [enFilaDe]);
      if (!rowCount) throw Object.assign(new Error("La alerta detrás de la que iba en fila ya no está vigente. Volvé a publicar."), { status: 409 });
    }
    const { rows: reemplazadas } = reemplazar.length
      ? await client.query(`UPDATE temp_extremas_publicaciones SET vigente_hasta = now() WHERE id = ANY($1::bigint[]) AND vigente_hasta > now() RETURNING id`, [reemplazar])
      : { rows: [] };
    const { rows } = await client.query(
      `INSERT INTO temp_extremas_publicaciones (usuario_id, tipo, vigente_hasta, periodo, en_fila_de, tramos, publicar_desde, vigente_desde) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8) RETURNING id, publicado_en, vigente_hasta`,
      [usuarioId, tipo, vigenteHasta, periodo.trim(), enFilaDe, JSON.stringify(tramos), programada, inicio || null]
    );
    const { id, publicado_en } = rows[0];
    if (reemplazar.length) await client.query(`UPDATE temp_extremas_publicaciones SET en_fila_de = $1 WHERE en_fila_de = ANY($2::bigint[])`, [id, reemplazar]);
    for (const z of zonas) {
      await client.query(`INSERT INTO temp_extremas_publicacion_departamentos (publicacion_id, departamento_id, categoria) VALUES ($1,$2,$3)`, [id, z.id, z.categoria]);
    }
    await registrarEvento(client, { publicacionId: id, evento: "publicada", usuarioId, detalle: { tipo, inicio: inicio || null, publicarDesde: programada ? programada.toISOString() : null, vigenteHasta: rows[0].vigente_hasta.toISOString(), periodo: periodo.trim(), enFilaDe, reemplaza: reemplazadas.map((r) => Number(r.id)) } });
    for (const r of reemplazadas) await registrarEvento(client, { publicacionId: r.id, evento: "reemplazada", usuarioId, detalle: { por: Number(id) } });
    await client.query("COMMIT");
    const iconos = iconosDeTipo(tipo, zonas);
    return { id: Number(id), tipo, publicadoEn: publicado_en.toISOString(), vigenteHasta: rows[0].vigente_hasta.toISOString(), periodo: periodo.trim(), enFilaDe, publicarDesde: programada ? programada.toISOString() : null, tramos, zonas, zonasBase: zonas, iconos, iconosBase: iconos };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

const COLUMNAS = `id, publicado_en, vigente_hasta, periodo, tipo, leyendas, tramos, en_fila_de, fijada, actualizada_en, visible_desde, publicar_desde, vigente_desde`;

/** La última publicada (aunque haya vencido), o null: con qué arranca el mapa del panel. */
async function actual() {
  await init();
  const p = store.getPool();
  if (!p) return null;
  const { rows } = await p.query(`SELECT ${COLUMNAS} FROM temp_extremas_publicaciones ORDER BY id DESC LIMIT 1`);
  return rows.length ? conDetalle(p, rows[0]) : null;
}

/** Zonas e ícono de una publicación (el ícono sale del tipo y del mapa: ver iconosDeTipo). */
async function conDetalle(p, { id, publicado_en, vigente_hasta, periodo, tipo, leyendas, tramos, en_fila_de, fijada, actualizada_en, publicar_desde, vigente_desde }) {
  const { rows: zonas } = await p.query(`SELECT departamento_id AS id, categoria FROM temp_extremas_publicacion_departamentos WHERE publicacion_id = $1`, [id]);
  const zonasActuales = zonasEn(zonas, tramos);
  const iconosBase = iconosDeTipo(tipo, zonas);
  return {
    id: Number(id), tipo, publicadoEn: publicado_en.toISOString(), vigenteHasta: vigente_hasta ? vigente_hasta.toISOString() : null, periodo: periodo || null,
    leyendas: leyendas || {}, tramos: tramos || {}, enFilaDe: en_fila_de ? Number(en_fila_de) : null,
    publicarDesde: publicar_desde ? publicar_desde.toISOString() : null, vigenteDesde: vigente_desde ? vigente_desde.toISOString() : null,
    fijada: !!fijada, actualizadaEn: actualizada_en ? actualizada_en.toISOString() : null,
    zonas: zonasActuales, zonasBase: zonas, iconos: iconosEn(iconosBase, zonasActuales), iconosBase,
  };
}

/**
 * Las que todavía no vencieron, separadas en las que se ven ahora en el embebido (más vieja primero) y las que esperan
 * en fila o programadas (la que esperan sigue vigente).
 */
async function pendientes() {
  await init();
  const p = store.getPool();
  if (!p) return { vigentes: [], enFila: [] };
  const { rows } = await p.query(`SELECT ${COLUMNAS} FROM temp_extremas_publicaciones WHERE vigente_hasta > now() ORDER BY publicado_en`);
  const ids = new Set(rows.map((r) => String(r.id)));
  const ahora = Date.now();
  const esperando = (r) => (r.en_fila_de != null && ids.has(String(r.en_fila_de))) || (r.publicar_desde && r.publicar_desde.getTime() > ahora);
  const [vigentes, enFila] = await Promise.all([rows.filter((r) => !esperando(r)), rows.filter(esperando)].map((rs) => Promise.all(rs.map((r) => conDetalle(p, r)))));
  // Desde cuándo se ve cada una (para /tv): al publicarse; si estaba en fila, cuando terminó la que esperaba.
  const guardado = new Map(rows.filter((r) => r.visible_desde).map((r) => [Number(r.id), r.visible_desde]));
  const previas = vigentes.filter((v) => v.enFilaDe != null).map((v) => v.enFilaDe);
  const finDe = new Map(previas.length ? (await p.query(`SELECT id, vigente_hasta FROM temp_extremas_publicaciones WHERE id = ANY($1::bigint[])`, [previas])).rows.map((r) => [Number(r.id), r.vigente_hasta]) : []);
  for (const v of vigentes) {
    const programada = rows.find((r) => Number(r.id) === v.id)?.publicar_desde;
    const fin = guardado.get(v.id) || (v.enFilaDe != null ? finDe.get(v.enFilaDe) : null) || programada;
    v.visibleDesde = fin && fin.getTime() > Date.parse(v.publicadoEn) ? fin.toISOString() : v.publicadoEn;
  }
  return { vigentes, enFila };
}

/** Las que se ven ahora en el embebido (más vieja primero): la fijada a mano si hay una; si no, todas las vigentes por fecha. */
async function vigentes() {
  const { vigentes: v, enFila } = await pendientes();
  const fijada = [...v, ...enFila].find((x) => x.fijada);
  return fijada ? [fijada] : v;
}

/** Anota un evento en el historial de la alerta. `db`: el pool o el cliente de una transacción abierta. */
async function registrarEvento(db, { publicacionId, evento, detalle = {}, usuarioId = null }) {
  await db.query(`INSERT INTO temp_extremas_eventos (publicacion_id, evento, detalle, usuario_id) VALUES ($1,$2,$3::jsonb,$4)`, [publicacionId, evento, JSON.stringify(detalle), usuarioId]);
}

/** Historial de una alerta, del más viejo al más nuevo. */
async function eventos(publicacionId) {
  await init();
  const p = store.getPool();
  if (!p) return [];
  const { rows } = await p.query(
    `SELECT e.evento, e.detalle, e.en, u.email AS usuario_email FROM temp_extremas_eventos e LEFT JOIN usuarios u ON u.id = e.usuario_id WHERE e.publicacion_id = $1 ORDER BY e.en, e.id`, [publicacionId]);
  return rows.map((r) => ({ evento: r.evento, detalle: r.detalle, en: r.en.toISOString(), usuarioEmail: r.usuario_email }));
}

/** Corre `fn(client)` dentro de una transacción. */
async function enTransaccion(fn) {
  await init();
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const r = await fn(client);
    await client.query("COMMIT");
    return r;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
const noPublicada = () => Object.assign(new Error("La alerta no está publicada."), { status: 404 });

/** Fija una publicación (vigente o en fila) en el embebido; `id` null = volver a lo automático. */
async function fijar(id, usuarioId = null) {
  await enTransaccion(async (client) => {
    if (id != null) {
      const { rowCount } = await client.query(`SELECT 1 FROM temp_extremas_publicaciones WHERE id = $1 AND vigente_hasta > now() FOR UPDATE`, [id]);
      if (!rowCount) throw noPublicada();
    }
    const { rows: antes } = await client.query(`UPDATE temp_extremas_publicaciones SET fijada = false WHERE fijada RETURNING id`);
    if (id != null) await client.query(`UPDATE temp_extremas_publicaciones SET fijada = true WHERE id = $1`, [id]);
    for (const r of antes) if (Number(r.id) !== id) await registrarEvento(client, { publicacionId: r.id, evento: "desfijada", usuarioId });
    if (id != null && !antes.some((r) => Number(r.id) === id)) await registrarEvento(client, { publicacionId: id, evento: "fijada", usuarioId });
  });
}

/**
 * La saca del embebido antes de que venza (o de la fila, si todavía no apareció). Las que esperaban a ésta pasan a esperar
 * a la que esperaba ella: si ésta ya se veía, aparecen ahora.
 */
async function despublicar(id, usuarioId = null) {
  await enTransaccion(async (client) => {
    const { rows: previa } = await client.query(`SELECT vigente_hasta FROM temp_extremas_publicaciones WHERE id = $1 AND vigente_hasta > now() FOR UPDATE`, [id]);
    // ¿Se veía? (no estaba en fila, o la que esperaba ya terminó). Se mira antes de despublicarla.
    const { rows: seVeia } = await client.query(
      `SELECT a.en_fila_de IS NULL OR NOT EXISTS (SELECT 1 FROM temp_extremas_publicaciones b WHERE b.id = a.en_fila_de AND b.vigente_hasta > now()) AS visible
         FROM temp_extremas_publicaciones a WHERE a.id = $1`, [id]);
    const { rows } = await client.query(`UPDATE temp_extremas_publicaciones SET vigente_hasta = now() WHERE id = $1 AND vigente_hasta > now() RETURNING en_fila_de`, [id]);
    if (!rows.length) throw noPublicada();
    await client.query(`UPDATE temp_extremas_publicaciones SET en_fila_de = $2, visible_desde = CASE WHEN $3 THEN now() ELSE visible_desde END WHERE en_fila_de = $1`, [id, rows[0].en_fila_de, !!seVeia[0]?.visible]);
    await registrarEvento(client, { publicacionId: id, evento: "despublicada", usuarioId, detalle: { ibaHasta: previa[0]?.vigente_hasta?.toISOString() ?? null } });
  });
}

/**
 * Borra una alerta por completo (para una hecha sin querer): ella, sus placas y su historial. A diferencia de despublicar,
 * no queda registro. Las que esperaban en fila detrás pasan a ocupar su lugar. Lo ya publicado en redes no se toca.
 */
async function eliminar(id) {
  await enTransaccion(async (client) => {
    const { rows } = await client.query(`SELECT en_fila_de, (en_fila_de IS NULL OR NOT EXISTS (SELECT 1 FROM temp_extremas_publicaciones b WHERE b.id = a.en_fila_de AND b.vigente_hasta > now())) AS visible
      FROM temp_extremas_publicaciones a WHERE a.id = $1 FOR UPDATE`, [id]);
    if (!rows.length) throw Object.assign(new Error("La alerta no existe."), { status: 404 });
    await client.query(`UPDATE temp_extremas_publicaciones SET en_fila_de = $2, visible_desde = CASE WHEN $3 THEN now() ELSE visible_desde END WHERE en_fila_de = $1`, [id, rows[0].en_fila_de, !!rows[0].visible]);
    // Las placas viven en otra tabla (placasExtremasStore), que puede no existir si nunca se sacó una.
    if ((await client.query(`SELECT to_regclass('temp_extremas_publicacion_placas') AS t`)).rows[0].t) await client.query(`DELETE FROM temp_extremas_publicacion_placas WHERE publicacion_id = $1`, [id]);
    await client.query(`DELETE FROM temp_extremas_eventos WHERE publicacion_id = $1`, [id]);
    await client.query(`DELETE FROM temp_extremas_publicaciones WHERE id = $1`, [id]);
  });
}

/** Error de una vigencia nueva para una alerta ya publicada (o en fila), o null. */
function errorDeCambioVigencia(vigenteHasta) {
  const t = Date.parse(vigenteHasta);
  if (typeof vigenteHasta !== "string" || Number.isNaN(t)) return "Elegí hasta cuándo está vigente la alerta.";
  if (t <= Date.now()) return "La vigencia tiene que ser una fecha y hora futura.";
  if (t > Date.now() + MAX_DIAS_EN_FILA * 24 * 3600 * 1000) return `La vigencia no puede superar los ${MAX_DIAS_EN_FILA} días.`;
  return null;
}

/**
 * Cambia hasta cuándo se ve una alerta publicada (o en fila), sin tocar su mapa. Las que esperan en fila detrás de ella
 * (y las de detrás de ésas) se corren lo mismo: aparecen cuando ésta termina, así que conservan cuánto duran.
 */
async function cambiarVigencia(id, vigenteHasta, usuarioId = null) {
  const error = errorDeCambioVigencia(vigenteHasta);
  if (error) throw Object.assign(new Error(error), { status: 400 });
  await enTransaccion(async (client) => {
    const { rows } = await client.query(`SELECT vigente_hasta FROM temp_extremas_publicaciones WHERE id = $1 AND vigente_hasta > now() FOR UPDATE`, [id]);
    if (!rows.length) throw noPublicada();
    const { rows: corridas } = await client.query(
      `WITH RECURSIVE detras AS (
         SELECT id FROM temp_extremas_publicaciones WHERE en_fila_de = $1 AND vigente_hasta > now()
         UNION SELECT a.id FROM temp_extremas_publicaciones a JOIN detras d ON a.en_fila_de = d.id WHERE a.vigente_hasta > now()
       )
       UPDATE temp_extremas_publicaciones SET vigente_hasta = vigente_hasta + ($2::timestamptz - $3::timestamptz) WHERE id IN (SELECT id FROM detras)
       RETURNING id, vigente_hasta`,
      [id, new Date(vigenteHasta), rows[0].vigente_hasta]
    );
    await client.query(`UPDATE temp_extremas_publicaciones SET vigente_hasta = $2, actualizada_en = now() WHERE id = $1`, [id, new Date(vigenteHasta)]);
    await registrarEvento(client, { publicacionId: id, evento: "vigencia_cambiada", usuarioId,
      detalle: { antes: rows[0].vigente_hasta.toISOString(), despues: new Date(vigenteHasta).toISOString(), corridas: corridas.map((r) => ({ id: Number(r.id), hasta: r.vigente_hasta.toISOString() })) } });
  });
}

/** Cambia la leyenda («periodo») que se lee en el mapa público de una publicada (o en fila); no toca el mapa ni la vigencia. */
async function cambiarLeyenda(id, periodo, usuarioId = null) {
  if (typeof periodo !== "string" || !periodo.trim() || periodo.length > MAX_PERIODO_PUBLICACION) throw Object.assign(new Error(`Escribí la leyenda (hasta ${MAX_PERIODO_PUBLICACION} caracteres).`), { status: 400 });
  await enTransaccion(async (client) => {
    const { rows } = await client.query(`SELECT periodo FROM temp_extremas_publicaciones WHERE id = $1 AND vigente_hasta > now() FOR UPDATE`, [id]);
    if (!rows.length) throw noPublicada();
    await client.query(`UPDATE temp_extremas_publicaciones SET periodo = $2, actualizada_en = now() WHERE id = $1`, [id, periodo.trim()]);
    await registrarEvento(client, { publicacionId: id, evento: "leyenda_cambiada", usuarioId, detalle: { antes: rows[0].periodo, despues: periodo.trim() } });
  });
}

const NIVELES_LEYENDA = ["Amarillo", "Naranja", "Rojo"];
/** Lo que se lee al tocar un departamento en el mapa público, según su nivel: { Naranja: "…", Amarillo: "…" }. Vacío = vuelve a lo de antes. */
async function cambiarLeyendas(id, leyendas, usuarioId = null) {
  if (!leyendas || typeof leyendas !== "object" || Array.isArray(leyendas)) throw Object.assign(new Error("Leyendas inválidas."), { status: 400 });
  const limpias = {};
  for (const [nivel, texto] of Object.entries(leyendas)) {
    if (!NIVELES_LEYENDA.includes(nivel) || typeof texto !== "string" || texto.length > MAX_PERIODO_PUBLICACION) throw Object.assign(new Error(`Cada leyenda admite hasta ${MAX_PERIODO_PUBLICACION} caracteres.`), { status: 400 });
    if (texto.trim()) limpias[nivel] = texto.trim();
  }
  await enTransaccion(async (client) => {
    const { rows } = await client.query(`SELECT leyendas FROM temp_extremas_publicaciones WHERE id = $1 AND vigente_hasta > now() FOR UPDATE`, [id]);
    if (!rows.length) throw noPublicada();
    await client.query(`UPDATE temp_extremas_publicaciones SET leyendas = $2::jsonb, actualizada_en = now() WHERE id = $1`, [id, JSON.stringify(limpias)]);
    await registrarEvento(client, { publicacionId: id, evento: "leyendas_cambiadas", usuarioId, detalle: { antes: rows[0].leyendas || {}, despues: limpias } });
  });
}

/** Guarda las vigencias individuales (ver tramosAlerta.js) de una publicada o en fila. `{}` las borra. */
async function cambiarTramos(id, tramos, usuarioId = null) {
  const ids = new Set(require("./departamentos").loadDepartamentos().map((d) => String(d.id)));
  await enTransaccion(async (client) => {
    const { rows } = await client.query(`SELECT vigente_hasta, tramos FROM temp_extremas_publicaciones WHERE id = $1 AND vigente_hasta > now() FOR UPDATE`, [id]);
    if (!rows.length) throw noPublicada();
    const error = errorDeTramos(tramos, ids, rows[0].vigente_hasta);
    if (error) throw Object.assign(new Error(error), { status: 400 });
    const limpios = normalizarTramos(tramos);
    await client.query(`UPDATE temp_extremas_publicaciones SET tramos = $2::jsonb, actualizada_en = now() WHERE id = $1`, [id, JSON.stringify(limpios)]);
    await registrarEvento(client, { publicacionId: id, evento: "vigencias_individuales_cambiadas", usuarioId, detalle: { antes: rows[0].tramos || {}, despues: limpios } });
  });
}

/**
 * Corrige el mapa (nivel por departamento) de una alerta ya publicada o en fila, sin republicarla: conserva su id, tipo,
 * período, vigencia, leyendas y placas. Los tramos de los departamentos cuyo nivel cambió se descartan, porque ya no corresponden.
 */
async function cambiarMapa(id, zonas, usuarioId = null) {
  const cambiaron = (antes, despues) => new Set(despues.filter((z) => antes.find((a) => String(a.id) === String(z.id))?.categoria !== z.categoria).map((z) => String(z.id)));
  const podar = (tramos, ids) => Object.fromEntries(Object.entries(tramos || {}).filter(([dep]) => !ids.has(dep)));
  await enTransaccion(async (client) => {
    const { rows } = await client.query(`SELECT tramos FROM temp_extremas_publicaciones WHERE id = $1 AND vigente_hasta > now() FOR UPDATE`, [id]);
    if (!rows.length) throw noPublicada();
    const { rows: antes } = await client.query(`SELECT departamento_id AS id, categoria FROM temp_extremas_publicacion_departamentos WHERE publicacion_id = $1`, [id]);
    await client.query(`DELETE FROM temp_extremas_publicacion_departamentos WHERE publicacion_id = $1`, [id]);
    for (const z of zonas) await client.query(`INSERT INTO temp_extremas_publicacion_departamentos (publicacion_id, departamento_id, categoria) VALUES ($1,$2,$3)`, [id, z.id, z.categoria]);
    const tramos = podar(rows[0].tramos, cambiaron(antes, zonas));
    await client.query(`UPDATE temp_extremas_publicaciones SET tramos = $2::jsonb, actualizada_en = now() WHERE id = $1`, [id, JSON.stringify(tramos)]);
    await registrarEvento(client, { publicacionId: id, evento: "mapa_corregido", usuarioId, detalle: { zonasAntes: antes, zonasDespues: zonas } });
  });
}

module.exports = { init, publicar, cambiarMapa, actual, pendientes, vigentes, despublicar, eliminar, cambiarVigencia, cambiarLeyenda, cambiarLeyendas, cambiarTramos, fijar, registrarEvento, eventos, errorDePublicacion, errorDeCambioVigencia, MAX_PERIODO_PUBLICACION, MAX_DIAS_EN_FILA };
