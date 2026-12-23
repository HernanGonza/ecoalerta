const { categorias: categoriasMeteo, errorDeZonas, normalizarZonas } = require('./alertasMeteorologicas');

/**
 * Catálogo de las «Alertas por temperaturas extremas» (calor o frío). Mismos niveles y colores que las alertas
 * meteorológicas; lo que cambia son los textos (efecto en la salud, según el SMN) y el fenómeno: una alerta es de UN
 * solo tipo, y su ícono (sol o copo de nieve) sale del tipo, con el color del nivel más alto del mapa.
 */
const tipos = [
  { id: 'calor', nombre: 'Calor extremo', titulo: 'CALOR EXTREMO', icono: 'sol' },
  { id: 'frio', nombre: 'Frío extremo', titulo: 'FRÍO EXTREMO', icono: 'copo' },
];

// Colores y acciones de las meteorológicas; los textos son los del SMN para temperaturas extremas (tal cual): `efecto` va
// en el título del nivel («Nivel rojo: efecto alto a extremo en la salud») y `texto` es su descripción.
const SMN = {
  Rojo: { efecto: 'efecto alto a extremo en la salud', texto: 'Muy peligrosas. Pueden afectar a todas las personas, incluso a las saludables.' },
  Naranja: { efecto: 'efecto moderado a alto en la salud', texto: 'Pueden ser muy peligrosas, especialmente para los grupos de riesgo.' },
  Amarillo: { efecto: 'efecto leve a moderado en la salud', texto: 'Pueden ser peligrosas, sobre todo para los grupos de riesgo, como niños y niñas, personas mayores de 65 años, con enfermedades crónicas.' },
  Verde: { efecto: 'sin efecto sobre la salud', texto: 'Sin peligro sobre la salud de la población.' },
};
const categorias = categoriasMeteo.map((c) => ({ ...c, titulo: `Nivel ${c.nombre.toLowerCase()}: ${SMN[c.nombre].efecto}`, texto: SMN[c.nombre].texto,
  descripcion: `${SMN[c.nombre].efecto.charAt(0).toUpperCase()}${SMN[c.nombre].efecto.slice(1)}. ${SMN[c.nombre].texto}` }));

const ORDEN_NIVEL = { Verde: 0, Amarillo: 1, Naranja: 2, Rojo: 3 };
const NIVELES_ALERTA = ['Amarillo', 'Naranja', 'Rojo'];

const errorDeTipo = (tipo) => (tipos.some((t) => t.id === tipo) ? null : 'Elegí si la alerta es por calor o por frío.');

/**
 * Los íconos que se ven en el mapa: uno solo, el del tipo, con el color del nivel más alto del mapa y, si hay
 * un segundo nivel, ese de segundo color (mismo criterio que los íconos de las alertas meteorológicas).
 * `zonas` = [{ id, categoria }].
 */
function iconosDeTipo(tipo, zonas = []) {
  const presentes = [...new Set(zonas.map((z) => z.categoria).filter((c) => NIVELES_ALERTA.includes(c)))].sort((a, b) => ORDEN_NIVEL[b] - ORDEN_NIVEL[a]);
  if (!presentes.length) return [];
  return [{ id: tipo, categoria: presentes[0], ...(presentes[1] ? { categoria2: presentes[1] } : {}) }];
}

/** Error de las zonas de una alerta de temperaturas extremas (los 17 departamentos), o null. */
const errorDeZonasExtremas = (zonas) => errorDeZonas(zonas);

/** El nivel más alto de un mapa (para el color de una placa o de una tarjeta). */
const nivelMaximo = (zonas = []) => zonas.map((z) => z.categoria).reduce((a, b) => ((ORDEN_NIVEL[b] || 0) > (ORDEN_NIVEL[a] || 0) ? b : a), 'Verde');

module.exports = { tipos, categorias, NIVELES_ALERTA, ORDEN_NIVEL, errorDeTipo, iconosDeTipo, errorDeZonas: errorDeZonasExtremas, normalizarZonas, nivelMaximo };
