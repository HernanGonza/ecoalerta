const test = require('node:test');
const assert = require('node:assert');
const t = require('../src/lib/temperaturasExtremas');
const g = require('../src/lib/generatePlacasExtremas');
const { loadDepartamentos } = require('../src/lib/departamentos');

const zonas = (f) => loadDepartamentos().map((d, i) => ({ id: String(d.id), categoria: f(i) }));

test('el ícono sale del tipo y del nivel más alto del mapa', () => {
  assert.deepEqual(t.iconosDeTipo('calor', zonas((i) => (i === 0 ? 'Rojo' : i === 1 ? 'Amarillo' : 'Verde'))), [{ id: 'calor', categoria: 'Rojo', categoria2: 'Amarillo' }]);
  assert.deepEqual(t.iconosDeTipo('frio', zonas((i) => (i < 2 ? 'Naranja' : 'Verde'))), [{ id: 'frio', categoria: 'Naranja' }]);
  assert.deepEqual(t.iconosDeTipo('frio', zonas(() => 'Verde')), []);
});

test('el tipo es calor o frío; las descripciones son las del SMN', () => {
  assert.equal(t.errorDeTipo('calor'), null);
  assert.ok(t.errorDeTipo('viento'));
  assert.match(t.categorias.find((c) => c.nombre === 'Rojo').descripcion, /alto a extremo/);
  assert.match(t.categorias.find((c) => c.nombre === 'Amarillo').descripcion, /leve a moderado/);
});

test('valida placas: tipo de alerta y de placa', () => {
  const aviso = { fenomeno: 'calor extremo', vigencia: '48 horas', zona: 'Todo Misiones', descripcion: 'Texto.' };
  assert.equal(g.errorDePlaca({ alerta: 'calor', tipo: 'aviso', nivel: 'Rojo', datos: aviso }), null);
  assert.ok(g.errorDePlaca({ alerta: 'granizo', tipo: 'aviso', nivel: 'Rojo', datos: aviso }));
  assert.ok(g.errorDePlaca({ alerta: 'calor', tipo: 'aviso', nivel: 'Verde', datos: aviso }));
  assert.ok(g.errorDePlaca({ alerta: 'calor', tipo: 'mapa', nivel: 'Rojo', datos: { zonas: [], periodo: 'x' } }));
});

test('la placa del mapa toma el nivel más alto y genera feed e historias', async () => {
  const z = zonas((i) => (i === 0 ? 'Naranja' : 'Verde'));
  const placa = g.normalizarPlaca({ alerta: 'frio', tipo: 'mapa', datos: { zonas: z, periodo: 'Hasta el jueves' } });
  assert.equal(placa.nivel, 'Naranja');
  const { feedPng, historiasPng } = await g.generarAmbos({ alerta: 'frio', ...placa });
  assert.ok(feedPng.length > 1000 && historiasPng.length > 1000);
});

test('las recomendaciones de cada tipo son válidas', () => {
  for (const a of ['calor', 'frio']) {
    assert.equal(g.errorDePlaca({ alerta: a, tipo: 'recomendaciones', nivel: 'Amarillo', datos: { fenomeno: 'calor extremo', items: g.RECOMENDACIONES_PREDETERMINADAS[a] } }), null);
  }
});

test('la placa del mapa admite niños y personas mayores (opcionales, sin repetir)', async () => {
  const z = zonas((i) => (i === 0 ? 'Rojo' : 'Verde'));
  const datos = (grupos) => ({ zonas: z, periodo: 'Hasta el jueves', grupos });
  assert.equal(g.errorDePlaca({ alerta: 'calor', tipo: 'mapa', nivel: 'Rojo', datos: datos(['ninos', 'mayores']) }), null);
  assert.equal(g.errorDePlaca({ alerta: 'frio', tipo: 'mapa', nivel: 'Rojo', datos: { zonas: z, periodo: 'x' } }), null);
  assert.ok(g.errorDePlaca({ alerta: 'calor', tipo: 'mapa', nivel: 'Rojo', datos: datos(['perros']) }));
  assert.ok(g.errorDePlaca({ alerta: 'calor', tipo: 'mapa', nivel: 'Rojo', datos: datos(['ninos', 'ninos']) }));
  const placa = g.normalizarPlaca({ alerta: 'calor', tipo: 'mapa', datos: datos(['mayores', 'ninos']) });
  assert.deepEqual(placa.datos.grupos, ['ninos', 'mayores']);
  const { feedPng } = await g.generarAmbos({ alerta: 'calor', ...placa });
  assert.ok(feedPng.length > 1000);
});
