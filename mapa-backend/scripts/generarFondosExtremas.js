/**
 * Arma los fondos de las placas de «Alertas por temperaturas extremas» a partir de una foto por tipo:
 *   data/alertas/temperaturas-extremas/<calor|frio>/foto.png  →  feed.png, historias.png, mapa-feed.png, mapa-historias.png
 * La foto se ajusta a toda la placa (recorte centrado), se oscurece para que se lea el texto blanco y se funde con el
 * pie de siempre («Emergencias 911…» y los logos del gobierno), que se toma de los fondos de las alertas meteorológicas.
 * Uso: node scripts/generarFondosExtremas.js     (cuando cambie una foto, se vuelve a correr)
 */
const fs = require('fs');
const path = require('path');
const { createCanvas, loadImage } = require('canvas');
const { OAK_SANS_TITULO } = require('../src/lib/fuentes');

const DATA = path.join(__dirname, '../data/alertas');
const OUT = path.join(DATA, 'temperaturas-extremas');
const RAYOS = path.join(DATA, 'aviso-especial');
const MAPA = path.join(DATA, 'placas-2025');
// `pie`: dónde empieza «Emergencias 911…» en el fondo (nada de la foto pasa de ahí).
const TAMANOS = {
  feed: { rayos: 'feed.png', mapa: 'fondo historias.png', pie: 2303, titulo: { x: 190, base: 308, ancho: 1750, alto: 120, centrado: false } },
  historias: { rayos: 'historias.png', mapa: 'fondo historias (2).png', pie: 3458, titulo: { x: 0, base: 394, ancho: 1900, alto: 130, centrado: true } },
};
const TITULO = { calor: 'ALERTA POR CALOR EXTREMO', frio: 'ALERTA POR FRÍO EXTREMO' };

async function componer(tipo, tamano, { pie_, fuentePie, conTitulo }) {
  const T = TAMANOS[tamano];
  const pie = await loadImage(path.join(fuentePie === 'mapa' ? MAPA : RAYOS, fuentePie === 'mapa' ? T.mapa : T.rayos));
  const W = pie.width, H = pie.height;
  const foto = await loadImage(path.join(OUT, tipo, 'foto.png'));
  const c = createCanvas(W, H), ctx = c.getContext('2d');
  // Foto: cubre toda la placa (recorte centrado), un poco desenfocada porque se agranda mucho.
  const k = Math.max(W / foto.width, H / foto.height);
  ctx.filter = 'blur(3px)';
  ctx.drawImage(foto, (W - foto.width * k) / 2, (H - foto.height * k) / 2, foto.width * k, foto.height * k);
  ctx.filter = 'none';
  // Oscurecido: parejo + más fuerte arriba (título) y hacia el pie.
  ctx.fillStyle = 'rgba(8,14,28,.55)'; ctx.fillRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(8,14,28,.35)'); g.addColorStop(0.25, 'rgba(8,14,28,0)'); g.addColorStop(1, 'rgba(8,14,28,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Pie: se funde a negro y se pega el del fondo original desde justo antes de «Emergencias».
  const corte = T.pie - 30, fundido = 420;
  const f = ctx.createLinearGradient(0, corte - fundido, 0, corte);
  f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = f; ctx.fillRect(0, corte - fundido, W, fundido);
  ctx.fillStyle = '#000'; ctx.fillRect(0, corte, W, H - corte);
  ctx.drawImage(pie, 0, corte, W, H - corte, 0, corte, W, H - corte);
  if (conTitulo) {
    const t = T.titulo, texto = TITULO[tipo];
    ctx.font = `bold 200px ${OAK_SANS_TITULO}`;
    const m = ctx.measureText(texto);
    const px = Math.floor(Math.min((200 * t.alto) / m.actualBoundingBoxAscent, (200 * t.ancho) / m.width));
    ctx.font = `bold ${px}px ${OAK_SANS_TITULO}`; ctx.fillStyle = '#fff'; ctx.textBaseline = 'alphabetic';
    ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 4;
    ctx.textAlign = t.centrado ? 'center' : 'left';
    ctx.fillText(texto, t.centrado ? W / 2 : t.x, t.base);
  }
  return c.toBuffer('image/png');
}

(async () => {
  for (const tipo of ['calor', 'frio']) {
    for (const tamano of ['feed', 'historias']) {
      fs.writeFileSync(path.join(OUT, tipo, `${tamano}.png`), await componer(tipo, tamano, { fuentePie: 'rayos', conTitulo: false }));
      fs.writeFileSync(path.join(OUT, tipo, `mapa-${tamano}.png`), await componer(tipo, tamano, { fuentePie: 'mapa', conTitulo: true }));
      console.log('ok', tipo, tamano);
    }
  }
})().catch((e) => { console.error(e); process.exit(1); });
