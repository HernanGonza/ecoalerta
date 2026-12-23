const fs = require('fs');
const path = require('path');
const { createCanvas, loadImage } = require('canvas');
const { OAK_SANS } = require('./fuentes');
const { dibujarIcono } = require('./iconosPlaca');
const { PLACAS_DIR, dibujarMapaEnRecuadro } = require('./misionesVectorMap');
const base = require('./generatePlacasAlerta');
const { tipos, categorias, errorDeZonas, errorDeTipo, iconosDeTipo } = require('./temperaturasExtremas');
const { errorDeTamanoPeriodo, TAMANO_PERIODO_PREDETERMINADO, MAX_PERIODO } = require('./generateAlertaMap');

/**
 * Placas de las «Alertas por temperaturas extremas» (calor o frío). Son las mismas cuatro de las alertas
 * meteorológicas (actualización de vigencia, recomendaciones, aviso de alerta y actualización de nivel; ver
 * generatePlacasAlerta.js, de donde sale la validación y el dibujo) más la del mapa. Cambian los textos, el ícono
 * (sol o copo de nieve) y el fondo, que depende del tipo.
 *
 * Fondos: data/alertas/temperaturas-extremas/<calor|frio>/<feed|historias>.png (placas de texto) y
 * .../<calor|frio>/mapa-<feed|historias>.png (placa del mapa). Si todavía no está el archivo de diseño se usa el de las
 * alertas meteorológicas, para que la placa se pueda generar igual.
 */
const DIR_FONDOS = path.join(__dirname, '../../data/alertas/temperaturas-extremas');
const DIR_RAYOS = path.join(__dirname, '../../data/alertas/aviso-especial');
const TAMANOS = ['feed', 'historias'];
const FONDOS_MAPA_RESPALDO = { feed: 'fondo historias.png', historias: 'fondo historias (2).png' };

const TIPO = Object.fromEntries(tipos.map((t) => [t.id, t]));
const COLOR = base.COLOR;
const ICONOS_TIPO = { calor: 'sol', frio: 'copo' };
// Grupos de riesgo que se pueden sumar a la placa del mapa (en calor y en frío): id → ícono y nombre.
const GRUPOS = { ninos: { icono: 'nino', nombre: 'Niños y niñas' }, mayores: { icono: 'mayor', nombre: 'Personas mayores' } };

/** Recomendaciones con las que arranca cada tipo (el panel las deja editar). Íconos de los dibujados. */
const RECOMENDACIONES_PREDETERMINADAS = {
  calor: [
    { icono: 'sol', texto: 'Evitá la exposición al sol entre las 10 y las 17 horas' },
    { icono: 'resguardo', texto: 'Permanecé en lugares frescos y ventilados' },
    { icono: 'lluvia', texto: 'Tomá agua seguido, aunque no tengas sed' },
    { icono: 'alerta', texto: 'Prestá atención a niños, mayores de 65 años y personas con enfermedades crónicas' },
    { icono: 'emergencias', texto: 'Ante Emergencias llamá a 911 o Defensa Civil 103' },
  ],
  frio: [
    { icono: 'resguardo', texto: 'Abrigate bien y evitá la exposición al aire libre' },
    { icono: 'alerta', texto: 'Protegé del frío a niños, mayores de 65 años y personas con enfermedades crónicas' },
    { icono: 'objetos', texto: 'Ventilá los ambientes y no uses braseros ni hornallas para calefaccionar' },
    { icono: 'informado', texto: 'Mantenete informado por canales oficiales' },
    { icono: 'emergencias', texto: 'Ante Emergencias llamá a 911 o Defensa Civil 103' },
  ],
};

/** Error de lo que manda el panel, o null. `tipo` de la placa (vigencia|recomendaciones|aviso|nivel|mapa) y `alerta` ('calor'|'frio'). */
function errorDePlaca({ alerta, tipo, nivel, datos } = {}) {
  return errorDeTipo(alerta) || (tipo === 'mapa' ? errorDePlacaMapa(datos) : base.errorDePlacaAlerta({ tipo, nivel, datos }));
}

function errorDePlacaMapa(d) {
  if (!d || typeof d !== 'object') return 'Faltan los datos de la placa.';
  if (d.grupos != null && (!Array.isArray(d.grupos) || new Set(d.grupos).size !== d.grupos.length || d.grupos.some((g) => !GRUPOS[g]))) return 'Los grupos de riesgo elegidos no son válidos.';
  return errorDeZonas(d.zonas) || errorDeTamanoPeriodo(d.tamanoPeriodo === undefined ? TAMANO_PERIODO_PREDETERMINADO : d.tamanoPeriodo)
    || (typeof d.periodo !== 'string' || !d.periodo.trim() || d.periodo.length > MAX_PERIODO ? 'Revisá el período.' : null);
}

const ORDEN = { Verde: 0, Amarillo: 1, Naranja: 2, Rojo: 3 };
function normalizarPlaca({ alerta, tipo, nivel, datos }) {
  if (tipo !== 'mapa') return base.normalizarPlacaAlerta({ tipo, nivel, datos });
  const zonas = datos.zonas.map((z) => ({ id: String(z.id), categoria: z.categoria }));
  // El nivel de la placa (el color de su tarjeta): el más alto de los departamentos.
  const nivelMax = zonas.map((z) => z.categoria).reduce((a, b) => (ORDEN[b] || 0) > (ORDEN[a] || 0) ? b : a, 'Verde');
  return { tipo: 'mapa', nivel: nivelMax, datos: { zonas, grupos: Object.keys(GRUPOS).filter((g) => (datos.grupos || []).includes(g)), periodo: datos.periodo, tamanoPeriodo: datos.tamanoPeriodo === undefined ? TAMANO_PERIODO_PREDETERMINADO : datos.tamanoPeriodo } };
}

/** Título y filas de cada tipo de placa de texto (misma estructura que generatePlacasAlerta.contenido). */
function contenido({ alerta, tipo, nivel, datos: d }) {
  const color = COLOR[nivel];
  const icono = ICONOS_TIPO[alerta];
  const conPunto = (s) => (/[.!?…)]$/.test(s) ? s : `${s}.`);
  if (tipo === 'vigencia') {
    return {
      titulo: ['ACTUALIZACIÓN DE VIGENCIA', `ALERTA ${nivel.replace(/o$/, 'a').toUpperCase()}`],
      filas: [
        ...d.zonas.map((z) => ({ icono: 'reloj', titulo: z.nombre.toUpperCase(), colorTitulo: z.nivel ? COLOR[z.nivel] : undefined, texto: base.lineaVigencia(z) })),
        { icono, texto: d.descripcion },
        ...(d.nota ? [{ icono: 'alerta', colorIcono: color, texto: d.nota }] : []),
      ],
    };
  }
  if (tipo === 'recomendaciones') {
    return { titulo: ['RECOMENDACIONES ANTE', `ALERTA POR ${d.fenomeno.toUpperCase()}`], filas: d.items.map((i) => ({ icono: i.icono, imagen: i.imagen, texto: i.texto })), iconoGrande: true };
  }
  if (tipo === 'nivel') {
    const orden = ['Verde', 'Amarillo', 'Naranja', 'Rojo'];
    const sube = orden.indexOf(nivel) > orden.indexOf(d.nivelAnterior);
    return {
      titulo: ['ACTUALIZACIÓN DE NIVEL', `ALERTA POR ${d.fenomeno.toUpperCase()}`],
      filas: [
        { icono: sube ? 'sube' : 'baja', colorIcono: color, texto: `El nivel de alerta pasa de ${d.nivelAnterior.toUpperCase()} a ${nivel.toUpperCase()}.` },
        { icono: 'ubicacion', texto: conPunto(d.zona) },
        { icono: 'reloj', texto: base.lineaVigenciaNivel(d.vigencia) },
        { icono, texto: d.descripcion },
      ],
    };
  }
  return {
    titulo: ['AVISO DE ALERTA', `POR ${d.fenomeno.toUpperCase()}`],
    filas: [
      { icono: 'reloj', texto: conPunto(`Vigencia: ${d.vigencia}`) },
      { icono: 'ubicacion', texto: conPunto(d.zona) },
      { icono, texto: d.descripcion },
      ...(d.nota ? [{ icono: 'alerta', colorIcono: color, texto: d.nota }] : []),
    ],
  };
}

const cache = new Map();
/** Imagen de fondo: la de diseño si existe; si no, la de rayos (placas de texto) o la de tormenta (mapa). */
function fondo(tipoAlerta, nombre, respaldo) {
  const clave = `${tipoAlerta}/${nombre}`;
  if (!cache.has(clave)) {
    const propio = path.join(DIR_FONDOS, tipoAlerta, nombre);
    cache.set(clave, loadImage(fs.existsSync(propio) ? propio : respaldo).catch((e) => { cache.delete(clave); throw e; }));
  }
  return cache.get(clave);
}

async function generatePlaca(placa, tamano = 'feed') {
  const error = errorDePlaca(placa) || (TAMANOS.includes(tamano) ? null : 'Tamaño inválido.');
  if (error) throw Object.assign(new Error(error), { status: 400 });
  if (placa.tipo === 'mapa') return generarMapa(placa, tamano);
  const { titulo, filas, iconoGrande } = contenido(placa);
  const color = COLOR[placa.nivel];
  const img = await fondo(placa.alerta, `${tamano}.png`, path.join(DIR_RAYOS, `${tamano}.png`));
  const L = base.LAYOUTS[tamano], W = img.width;
  const canvas = createCanvas(W, img.height), ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const { zonaY, zonaH } = base.dibujarTitulo(ctx, W, L, titulo, color);
  const plan = base.planearFilas(ctx, W, L, filas, zonaH, iconoGrande);
  if (!plan) throw Object.assign(new Error('El texto es demasiado largo para la placa: acortalo un poco.'), { status: 400 });
  await base.dibujarFilas(ctx, W, plan, zonaY, zonaH, color);
  await base.dibujarFuenteSmn(ctx, W, L, tamano);
  return canvas.toBuffer('image/png');
}

async function generarAmbos(placa) {
  const [feedPng, historiasPng] = await Promise.all(TAMANOS.map((t) => generatePlaca(placa, t)));
  return { feedPng, historiasPng };
}

// --- Placa del mapa ---------------------------------------------------------------------------------------------
// Mismo acomodo que generateAlertaMap (período arriba, caja «NIVEL DE ALERTA», mapa coloreado por departamento); en
// lugar de la lista de fenómenos va un solo renglón: el ícono (sol o copo) con «Calor extremo» / «Frío extremo»,
// subrayado con el color del nivel más alto (y mitad y mitad si hay un segundo nivel).
const LAYOUTS_MAPA = {
  feed: { periodo: { x: 180, y: 345, w: 860, h: 175, r: 87 }, mapa: { x: 431, y: 414, w: 1614, h: 2011 }, niveles: { x: 150, y: 540, w: 1040, fuente: 31 }, fenomeno: { x: 165, iw: 190, fontSize: 46, gap: 30 } },
  historias: { periodo: { x: 630, y: 448, w: 945, h: 200, r: 100 }, mapa: { x: 191, y: 979, w: 1862, h: 2319 }, niveles: { x: 140, y: 720, w: 1090, fuente: 38 }, fenomeno: { x: 165, iw: 250, fontSize: 60, gap: 40 } },
};
const FUENTE_PERIODO_MIN = 22;

function pill(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
  ctx.lineTo(x + w, y + h - r); ctx.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  ctx.lineTo(x + r, y + h); ctx.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  ctx.lineTo(x, y + r); ctx.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  ctx.closePath();
}
function ajustar(ctx, texto, maxWidth) {
  const lineas = []; let actual = '';
  for (const palabra of texto.split(' ')) {
    const prueba = actual ? `${actual} ${palabra}` : palabra;
    if (ctx.measureText(prueba).width > maxWidth && actual) { lineas.push(actual); actual = palabra; } else actual = prueba;
  }
  if (actual) lineas.push(actual);
  return lineas;
}
const ORDEN_CAJA = ['Rojo', 'Naranja', 'Amarillo', 'Verde'];
/** Caja translúcida «NIVEL DE ALERTA» con los 4 niveles, sus títulos y descripciones (los del SMN). Devuelve su borde de abajo. */
function dibujarCajaNiveles(ctx, { x, y, w, fuente }) {
  const pad = Math.round(fuente * 1.1), punto = Math.round(fuente * 0.62), sangria = punto * 2 + Math.round(fuente * 0.55);
  const anchoTexto = w - 2 * pad - sangria, lh = Math.round(fuente * 1.25);
  const filas = ORDEN_CAJA.map((n) => {
    const c = categorias.find((k) => k.nombre === n);
    ctx.font = `bold ${fuente}px ${OAK_SANS}`;
    const tit = ajustar(ctx, c.titulo, anchoTexto);
    ctx.font = `${Math.round(fuente * 0.92)}px ${OAK_SANS}`;
    return { c, tit, lin: ajustar(ctx, c.texto, anchoTexto) };
  });
  const tituloH = Math.round(fuente * 1.9), aire = Math.round(fuente * 0.7);
  const alto = pad + tituloH + filas.reduce((s, f) => s + (f.tit.length + f.lin.length) * lh + aire, 0) - aire + pad;
  ctx.fillStyle = 'rgba(255,255,255,.14)'; pill(ctx, x, y, w, alto, Math.round(fuente * 1.6)); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.font = `bold ${Math.round(fuente * 1.25)}px ${OAK_SANS}`;
  ctx.fillText('NIVEL DE ALERTA', x + pad, y + pad + Math.round(fuente * 1.1));
  let yy = y + pad + tituloH;
  for (const { c, tit, lin } of filas) {
    ctx.fillStyle = c.color; ctx.beginPath(); ctx.arc(x + pad + punto, yy + Math.round(fuente * 0.55), punto, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `bold ${fuente}px ${OAK_SANS}`;
    tit.forEach((l, i) => ctx.fillText(l, x + pad + sangria, yy + fuente + i * lh));
    ctx.font = `${Math.round(fuente * 0.92)}px ${OAK_SANS}`;
    lin.forEach((l, i) => ctx.fillText(l, x + pad + sangria, yy + fuente + (tit.length + i) * lh));
    yy += (tit.length + lin.length) * lh + aire;
  }
  return y + alto;
}

async function generarMapa({ alerta, datos: d }, tamano) {
  const { zonas, periodo, grupos = [], tamanoPeriodo = TAMANO_PERIODO_PREDETERMINADO } = d;
  const layout = LAYOUTS_MAPA[tamano];
  const img = await fondo(alerta, `mapa-${tamano}.png`, path.join(PLACAS_DIR, FONDOS_MAPA_RESPALDO[tamano]));
  const canvas = createCanvas(img.width, img.height), ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const colorDe = new Map(categorias.map((c) => [c.nombre, c.color]));
  await dibujarMapaEnRecuadro(ctx, new Map(zonas.map((z) => [String(z.id), colorDe.get(z.categoria)])), layout.mapa);

  // Caja «NIVEL DE ALERTA»: cada nivel con su título y la descripción del SMN (el alto sale del texto).
  const cajaBottom = dibujarCajaNiveles(ctx, layout.niveles);

  // Período: pill blanca con ajuste automático (como en la placa de las meteorológicas).
  const p = layout.periodo;
  ctx.fillStyle = '#fff'; pill(ctx, p.x, p.y, p.w, p.h, p.r); ctx.fill();
  const parrafos = periodo.trim().split('\n').map((l) => l.trim()).filter(Boolean);
  const ancho = p.w - 140, alto = p.h - 60;
  let fuente = tamanoPeriodo, lineas, lineH;
  for (;;) {
    ctx.font = `bold ${fuente}px ${OAK_SANS}`;
    lineas = parrafos.flatMap((x) => ajustar(ctx, x, ancho));
    lineH = fuente * 1.15;
    if (lineas.length * lineH <= alto || fuente <= FUENTE_PERIODO_MIN) break;
    fuente -= 2;
  }
  ctx.fillStyle = '#171717'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const cx = p.x + p.w / 2, cy = p.y + p.h / 2, off = (lineas.length - 1) * lineH / 2;
  lineas.forEach((l, i) => ctx.fillText(l, cx, cy - off + i * lineH, ancho));

  // Fenómeno: ícono + nombre subrayado con el color del nivel (o dos mitades).
  const ic = iconosDeTipo(alerta, zonas)[0];
  if (ic) {
    const f = { ...layout.fenomeno, y: cajaBottom + 60 };
    dibujarIcono(ctx, ICONOS_TIPO[alerta], f.x, f.y, f.iw, '#fff');
    const tx = f.x + f.iw + f.gap, baseline = f.y + f.iw / 2 + Math.round(f.fontSize * 0.34), nombre = TIPO[alerta].nombre;
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#fff'; ctx.font = `bold ${f.fontSize}px ${OAK_SANS}`;
    ctx.fillText(nombre, tx, baseline);
    const tw = ctx.measureText(nombre).width, uy = baseline + Math.round(f.fontSize * 0.3), uh = Math.max(4, Math.round(f.fontSize * 0.18));
    if (ic.categoria2) {
      const mitad = Math.round(tw / 2);
      ctx.fillStyle = colorDe.get(ic.categoria); ctx.fillRect(tx, uy, mitad, uh);
      ctx.fillStyle = colorDe.get(ic.categoria2); ctx.fillRect(tx + mitad, uy, tw - mitad, uh);
    } else { ctx.fillStyle = colorDe.get(ic.categoria); ctx.fillRect(tx, uy, tw, uh); }
    // Grupos de riesgo (opcionales): una fila más chica debajo de cada uno, con el mismo subrayado.
    const gi = Math.round(f.iw * 0.68), paso = Math.round(gi * 1.2), gf = Math.round(f.fontSize * 0.78);
    grupos.forEach((id, i) => {
      const gy = f.y + f.iw + 40 + i * paso, g = GRUPOS[id];
      dibujarIcono(ctx, g.icono, f.x + Math.round((f.iw - gi) / 2), gy, gi, '#fff');
      const gx = f.x + f.iw + f.gap, gb = gy + gi / 2 + Math.round(gf * 0.34);
      ctx.font = `bold ${gf}px ${OAK_SANS}`; ctx.fillStyle = '#fff'; ctx.fillText(g.nombre, gx, gb);
      const gw = ctx.measureText(g.nombre).width, guy = gb + Math.round(gf * 0.3), guh = Math.max(4, Math.round(gf * 0.18));
      if (ic.categoria2) {
        const mitad = Math.round(gw / 2);
        ctx.fillStyle = colorDe.get(ic.categoria); ctx.fillRect(gx, guy, mitad, guh);
        ctx.fillStyle = colorDe.get(ic.categoria2); ctx.fillRect(gx + mitad, guy, gw - mitad, guh);
      } else { ctx.fillStyle = colorDe.get(ic.categoria); ctx.fillRect(gx, guy, gw, guh); }
    });
  }
  return canvas.toBuffer('image/png');
}

module.exports = { generatePlaca, generarAmbos, errorDePlaca, normalizarPlaca, RECOMENDACIONES_PREDETERMINADAS, ICONOS: base.ICONOS, LIMITES: base.LIMITES, TIPOS: [...base.TIPOS, 'mapa'], TAMANOS, GRUPOS };
