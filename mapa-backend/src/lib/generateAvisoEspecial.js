const { createCanvas, loadImage } = require('canvas');

/**
 * Placa de "Aviso especial": aviso corto de texto libre (ej. "se están formando
 * tormentas en Paraguay en dirección a Misiones") con una captura de radar o satélite que
 * sube el operador. Mismo estilo que las placas de las alertas (generatePlacasAlerta.js):
 *
 *  - Título de dos líneas editables: la 1.ª blanca ("AVISO ESPECIAL") y la 2.ª, opcional, del
 *    color del nivel ("POR TORMENTAS"), con la raya blanca debajo.
 *  - La captura en una tarjeta con marco blanco, lo más grande que deje el texto.
 *  - Debajo, las filas con ícono, sin caja (directo sobre la foto, como las otras placas): la
 *    nube con el texto y el reloj con "Aviso emitido el 04/10/2026 a las 10:30hs.".
 *  - Tres colores independientes (amarillo, naranja, rojo, verde o blanco): el del título (las dos líneas), el del texto y el de la línea de emisión.
 * Toda la letra es Oak Sans (ExtraBold en el título). La captura es opcional: sin ella el texto
 * ocupa toda la placa, con letra más grande. Fondos: los de rayos limpios de
 * data/alertas/aviso-especial (los mismos de las placas de alertas, el predeterminado) o cualquiera
 * de las 33 fotos de las placas del pronóstico (con un degradé oscuro para que se lea).
 */
const path = require('path');
const { PLACAS_DIR } = require('./misionesVectorMap');
const { FONDOS, FONDOS_DIR, TAMANOS: TAMANOS_FOTO, FOTO } = require('./generatePronosticoFoto');
const { dibujarTitulo, planearFilas, dibujarFilas, loadFondos: fondosAlertas, LAYOUTS, COLOR } = require('./generatePlacasAlerta');

const TITULO = 'AVISO ESPECIAL';
const TAMANOS = ['feed', 'historias'];
const MAX_TEXTO = 500, MAX_TITULO = 40;
const COLORES = ['Amarillo', 'Naranja', 'Rojo', 'Verde', 'Blanco'];
// Ícono de la fila del texto (el fenómeno del aviso): los mismos de las alertas. `sprite`: ícono diseñado de las alertas
// meteorológicas (data/alertas/placas-2025/iconos); `canvas`: ícono dibujado (ver iconosPlaca.js). Predeterminado: tormentas.
const ICONOS_AVISO = [
  { id: 'tormentas', nombre: 'Tormentas', canvas: 'tormenta' }, { id: 'tormentas-severas', nombre: 'Tormentas severas', sprite: true },
  { id: 'lluvias-intensas', nombre: 'Lluvias intensas', sprite: true }, { id: 'vientos-fuertes', nombre: 'Vientos fuertes', sprite: true },
  { id: 'granizo', nombre: 'Granizo', sprite: true }, { id: 'inundacion', nombre: 'Inundación', sprite: true },
  { id: 'calor', nombre: 'Calor extremo', canvas: 'sol' }, { id: 'frio', nombre: 'Frío extremo', canvas: 'copo' },
];
const ICONO_PREDETERMINADO = 'tormentas';
// Líneas extra (cada una con su ícono) que se suman debajo del texto principal.
const MAX_LINEAS = 4, MAX_TEXTO_LINEA = 300;
const spritesCache = new Map();
/** Fila del texto con el ícono elegido: { icono } (dibujado) o { imagen } (PNG de 350×324 recortado del sprite de las alertas). */
async function filaIcono(id) {
  const i = ICONOS_AVISO.find((x) => x.id === (id || ICONO_PREDETERMINADO));
  if (i.canvas) return { icono: i.canvas };
  if (!spritesCache.has(i.id)) {
    spritesCache.set(i.id, (async () => {
      const img = await loadImage(path.join(PLACAS_DIR, 'iconos', `${i.id}.png`));
      // Se recorta al dibujo (el sprite trae márgenes) y se centra en un cuadrado, para que se vea del tamaño de los demás íconos.
      const src = createCanvas(350, 324), sc = src.getContext('2d');
      sc.drawImage(img, 0, 0, 350, 324, 0, 0, 350, 324);
      const px = sc.getImageData(0, 0, 350, 324).data;
      let x0 = 350, y0 = 324, x1 = 0, y1 = 0;
      for (let y = 0; y < 324; y++) for (let x = 0; x < 350; x++) if (px[(y * 350 + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const lado = Math.max(x1 - x0, y1 - y0) + 1, c = createCanvas(lado, lado);
      c.getContext('2d').drawImage(src, x0, y0, x1 - x0 + 1, y1 - y0 + 1, Math.round((lado - (x1 - x0 + 1)) / 2), Math.round((lado - (y1 - y0 + 1)) / 2), x1 - x0 + 1, y1 - y0 + 1);
      return c.toBuffer('image/png');
    })().catch((e) => { spritesCache.delete(i.id); throw e; }));
  }
  return { imagen: await spritesCache.get(i.id) };
}

const hexDe = (c) => (c === 'Blanco' || !c ? '#fff' : COLOR[c]);

// Caja máxima de la captura (sin el marco); se ajusta sin recortar y se achica si el texto no entra.
const IMAGEN = { feed: { w: 1750, h: 880 }, historias: { w: 1870, h: 1400 } };
const AIRE = 70; // entre la tarjeta de la captura y las filas
const MARCO = 16, RADIO_TARJETA = 24;
// Si el texto no entra con letra cómoda, la imagen se achica de a pasos (hasta la mitad).
const ESCALAS_IMAGEN = [1, 0.9, 0.8, 0.7, 0.6, 0.5];
const FUENTE_COMODA = { feed: 70, historias: 84 };

const loadFondos = fondosAlertas;
const esFoto = (fondo) => fondo != null && fondo !== '' && fondo !== 'rayos';
// Sin captura el texto es lo único de la placa: letra hasta 1,4 veces la de siempre.
const FUENTE_SIN_IMAGEN = 1.4;

const RE_EMITIDO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
/** "AAAA-MM-DDTHH:mm" (hora de Misiones, como sale de <input type="datetime-local">). */
function lineaEmision(emitidoEn) {
  const [, a, m, d, hh, mm] = RE_EMITIDO.exec(emitidoEn);
  return `Aviso emitido el ${d}/${m}/${a} a las ${hh}:${mm}hs.`;
}

function errorDeAvisoEspecial({ texto, emitidoEn, titulo = TITULO, subtitulo = '', colorTitulo = null, colorTexto = null, colorEmision = null, fondo = null, icono = null, lineas = null }) {
  if (lineas != null) {
    if (!Array.isArray(lineas) || lineas.length > MAX_LINEAS) return `Podés sumar hasta ${MAX_LINEAS} líneas más.`;
    for (const l of lineas) {
      if (!l || typeof l.texto !== 'string' || !l.texto.trim() || l.texto.length > MAX_TEXTO_LINEA) return `Completá el texto de cada línea (hasta ${MAX_TEXTO_LINEA} caracteres).`;
      if (l.icono != null && l.icono !== '' && !ICONOS_AVISO.some((i) => i.id === l.icono)) return 'Elegí un ícono de la lista en cada línea.';
    }
  }
  if (icono != null && icono !== '' && !ICONOS_AVISO.some((i) => i.id === icono)) return 'Elegí un ícono de la lista.';
  if (typeof texto !== 'string' || !texto.trim() || texto.length > MAX_TEXTO) return `Escribí el aviso (hasta ${MAX_TEXTO} caracteres).`;
  const f = typeof emitidoEn === 'string' && RE_EMITIDO.exec(emitidoEn);
  if (!f || Number.isNaN(Date.parse(`${emitidoEn}:00-03:00`)) || +f[2] < 1 || +f[2] > 12 || +f[3] < 1 || +f[3] > 31 || +f[4] > 23 || +f[5] > 59) return 'Elegí la fecha y hora de emisión.';
  if (typeof titulo !== 'string' || !titulo.trim() || titulo.length > MAX_TITULO) return `Escribí el título (hasta ${MAX_TITULO} caracteres).`;
  if (typeof subtitulo !== 'string' || subtitulo.length > MAX_TITULO) return `La segunda línea del título admite hasta ${MAX_TITULO} caracteres.`;
  for (const c of [colorTitulo, colorTexto, colorEmision]) if (c != null && c !== '' && !COLORES.includes(c)) return 'Color inválido.';
  if (esFoto(fondo) && !FONDOS.some((f) => f.id === Number(fondo))) return 'Elegí un fondo de la lista.';
  return null;
}

/** Tamaño de la imagen dentro de la caja, sin recortar (contain), agrandando si es chica. */
function contener(iw, ih, maxW, maxH) {
  const k = Math.min(maxW / iw, maxH / ih);
  return { w: Math.round(iw * k), h: Math.round(ih * k) };
}

function rectRedondeado(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Desenfoque de caja separable (horizontal + vertical) sobre un canal RGBA; tres
// pasadas se parecen a un gaussiano. Sólo para la máscara de enfoque de la captura.
function desenfocar(src, w, h, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src);
  const pasada = (entrada, salida, horizontal) => {
    const largo = horizontal ? w : h, filas = horizontal ? h : w, div = 2 * r + 1;
    for (let f = 0; f < filas; f++) {
      for (let c = 0; c < 3; c++) {
        const idx = (i) => ((horizontal ? f * w + i : i * w + f) << 2) + c;
        let suma = 0;
        for (let i = -r; i <= r; i++) suma += entrada[idx(Math.min(largo - 1, Math.max(0, i)))];
        for (let i = 0; i < largo; i++) {
          salida[idx(i)] = suma / div;
          suma += entrada[idx(Math.min(largo - 1, i + r + 1))] - entrada[idx(Math.max(0, i - r))];
        }
      }
    }
  };
  for (let k = 0; k < 3; k++) { pasada(out, tmp, true); pasada(tmp, out, false); }
  return out;
}

/**
 * Mejora la captura ya escalada: máscara de enfoque (radio 2, 130 %), +8 % contraste,
 * +10 % saturación, +2 % brillo. Las capturas de radar suelen venir chicas y lavadas.
 */
function mejorarImagen(ctx, w, h) {
  const datos = ctx.getImageData(0, 0, w, h), p = datos.data;
  const borroso = desenfocar(p, w, h, 1);
  for (let i = 0; i < p.length; i += 4) {
    let r = p[i] + 1.3 * (p[i] - borroso[i]);
    let g = p[i + 1] + 1.3 * (p[i + 1] - borroso[i + 1]);
    let b = p[i + 2] + 1.3 * (p[i + 2] - borroso[i + 2]);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    r = lum + (r - lum) * 1.1; g = lum + (g - lum) * 1.1; b = lum + (b - lum) * 1.1;
    p[i] = ((r - 128) * 1.08 + 128) * 1.02;
    p[i + 1] = ((g - 128) * 1.08 + 128) * 1.02;
    p[i + 2] = ((b - 128) * 1.08 + 128) * 1.02; // Uint8ClampedArray recorta a 0–255 solo
  }
  ctx.putImageData(datos, 0, 0);
}

function prepararCaptura(img, w, h) {
  const c = createCanvas(w, h), ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  mejorarImagen(ctx, w, h);
  return c;
}

/**
 * Genera la placa en un formato. `imagen`: Buffer (PNG/JPEG) o una imagen ya cargada
 * con loadImage (para no decodificarla dos veces al generar feed + historias).
 */
async function generateAvisoEspecial({ texto, emitidoEn, imagen = null, titulo = TITULO, subtitulo = '', colorTitulo = null, colorTexto = null, colorEmision = null, fondo = null, icono = null, lineas = null, tamano = 'feed' }) {
  const error = errorDeAvisoEspecial({ texto, emitidoEn, titulo, subtitulo, colorTitulo, colorTexto, colorEmision, fondo, icono, lineas }) || (TAMANOS.includes(tamano) ? null : 'Tamaño inválido.');
  if (error) throw Object.assign(new Error(error), { status: 400 });
  const img = Buffer.isBuffer(imagen) ? await cargarCaptura(imagen) : imagen;
  let L = LAYOUTS[tamano], canvas, ctx, W;
  if (esFoto(fondo)) {
    // Foto de las placas del pronóstico. Lo útil llega hasta la franja de logos de la foto.
    const { w, h } = TAMANOS_FOTO[tamano];
    W = w; canvas = createCanvas(w, h); ctx = canvas.getContext('2d');
    const foto = await loadImage(path.join(FONDOS_DIR, `${Number(fondo)}.jpg`));
    // Igual que la placa del pronóstico: la foto entera en feed; en historias, el centro a lo alto (los logos del pie entran enteros).
    const k = h / foto.height, sw = w / k;
    ctx.drawImage(foto, (foto.width - sw) / 2, 0, sw, foto.height, 0, 0, w, h);
    const pie = Math.round((FOTO.pie / FOTO.h) * h);
    // Degradé oscuro arriba (título) y abajo, los mismos de la placa del pronóstico.
    let g = ctx.createLinearGradient(0, 0, 0, h * 0.34);
    g.addColorStop(0, 'rgba(6,14,12,0.72)'); g.addColorStop(1, 'rgba(6,14,12,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h * 0.34);
    g = ctx.createLinearGradient(0, pie - h * 0.36, 0, pie);
    g.addColorStop(0, 'rgba(6,14,12,0)'); g.addColorStop(1, 'rgba(6,14,12,0.78)');
    ctx.fillStyle = g; ctx.fillRect(0, pie - h * 0.36, w, h * 0.36);
    L = { ...(tamano === 'feed' ? { ...L, tituloY: 130, linea1: 70, linea2: 112 } : L), pie };
  } else {
    const base = (await loadFondos())[tamano];
    W = base.width; canvas = createCanvas(W, base.height); ctx = canvas.getContext('2d');
    ctx.drawImage(base, 0, 0);
  }
  const color = hexDe(colorTitulo);

  // 1) Título (como las placas de alertas).
  const mayus = (t) => t.trim().toLocaleUpperCase('es-AR');
  const { zonaY, zonaH } = dibujarTitulo(ctx, W, L, [mayus(titulo), subtitulo.trim() ? mayus(subtitulo) : ''], color, color);

  // 2) Reparto: la captura lo más grande posible; si el texto no entra con letra cómoda, se
  // achica la captura de a pasos antes de achicar más la letra.
  const filas = [
    { ...(await filaIcono(icono)), texto: texto.trim(), colorTexto: hexDe(colorTexto) },
    ...(await Promise.all((lineas || []).map(async (l) => ({ ...(await filaIcono(l.icono)), texto: l.texto.trim(), colorTexto: hexDe(colorTexto) })))),
    { icono: 'reloj', texto: lineaEmision(emitidoEn), colorTexto: hexDe(colorEmision) },
  ];
  let elegido = null;
  if (!img) {
    // Sin captura: todo el espacio para el texto.
    const plan = planearFilas(ctx, W, L, filas, zonaH, false, Math.round(L.fuenteMax * FUENTE_SIN_IMAGEN));
    if (!plan) throw Object.assign(new Error('El texto es demasiado largo para la placa: acortalo un poco.'), { status: 400 });
    // El bloque queda pegado al título (no centrado en toda la zona): las filas con poco aire entre sí y el resto de la placa libre.
    const suma = plan.medidas.reduce((t, m) => t + m.alto, 0), aire = Math.round(plan.f * 1.1);
    await dibujarFilas(ctx, W, plan, zonaY + Math.round(plan.f * 0.5), suma + aire * (plan.medidas.length - 1), color);
    return canvas.toBuffer('image/png');
  }
  for (const escala of ESCALAS_IMAGEN) {
    const tam = contener(img.width, img.height, IMAGEN[tamano].w * escala, IMAGEN[tamano].h * escala);
    const alto = tam.h + 2 * MARCO + AIRE;
    const plan = planearFilas(ctx, W, L, filas, zonaH - alto);
    if (plan) elegido = { tam, alto, plan };
    if (plan && plan.f >= FUENTE_COMODA[tamano]) break;
  }
  if (!elegido) throw Object.assign(new Error('El texto es demasiado largo para la placa: acortalo un poco.'), { status: 400 });
  const { tam, alto, plan } = elegido;
  // El bloque (captura + filas) queda centrado en la zona libre.
  const libre = zonaH - alto - plan.total, arriba = zonaY + Math.max(0, libre * 0.35);

  // 3) Tarjeta de la captura: sombra, marco blanco redondeado y la captura mejorada adentro.
  const tw = tam.w + 2 * MARCO, th = tam.h + 2 * MARCO, tx = Math.round((W - tw) / 2), ty = Math.round(arriba);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.47)'; ctx.shadowBlur = 32; ctx.shadowOffsetY = 20;
  ctx.fillStyle = '#fff';
  rectRedondeado(ctx, tx, ty, tw, th, RADIO_TARJETA);
  ctx.fill();
  ctx.restore();
  ctx.save();
  rectRedondeado(ctx, tx + MARCO, ty + MARCO, tam.w, tam.h, Math.max(4, RADIO_TARJETA - MARCO));
  ctx.clip();
  ctx.drawImage(prepararCaptura(img, tam.w, tam.h), tx + MARCO, ty + MARCO);
  ctx.restore();

  // 4) Filas, sin caja, en lo que queda debajo de la captura.
  const filasY = ty + th + AIRE;
  await dibujarFilas(ctx, W, plan, filasY, zonaY + zonaH - filasY, color);
  return canvas.toBuffer('image/png');
}

/** Decodifica la captura subida; error 400 si no es una imagen válida o es diminuta. */
async function cargarCaptura(buffer) {
  let img;
  try { img = await loadImage(buffer); }
  catch { throw Object.assign(new Error('La imagen no se pudo leer: subí un JPG o PNG.'), { status: 400 }); }
  if (img.width < 50 || img.height < 50) throw Object.assign(new Error('La imagen es demasiado chica.'), { status: 400 });
  return img;
}

/** Feed + historias de una sola vez (la captura se decodifica una vez). */
async function generarAvisoEspecialAmbos({ texto, emitidoEn, imagen = null, titulo, subtitulo, colorTitulo, colorTexto, colorEmision, fondo = null, icono = null, lineas = null }) {
  const img = imagen ? await cargarCaptura(imagen) : null;
  const [feedPng, historiasPng] = await Promise.all(TAMANOS.map((tamano) => generateAvisoEspecial({ texto, emitidoEn, imagen: img, titulo, subtitulo, colorTitulo, colorTexto, colorEmision, fondo, icono, lineas, tamano })));
  return { feedPng, historiasPng };
}

module.exports = { ICONOS_AVISO, MAX_LINEAS, MAX_TEXTO_LINEA, loadFondos, generateAvisoEspecial, generarAvisoEspecialAmbos, errorDeAvisoEspecial, lineaEmision, contener, TITULO, MAX_TEXTO, MAX_TITULO, TAMANOS };
