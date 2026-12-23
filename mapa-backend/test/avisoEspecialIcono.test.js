const test = require('node:test');
const assert = require('node:assert');
const { generateAvisoEspecial, errorDeAvisoEspecial, ICONOS_AVISO } = require('../src/lib/generateAvisoEspecial');

const base = { texto: 'Se forman tormentas en Paraguay.', emitidoEn: '2026-12-23T10:30' };

test('el ícono del aviso es opcional y tiene que ser de la lista', () => {
  assert.equal(errorDeAvisoEspecial(base), null);
  assert.equal(errorDeAvisoEspecial({ ...base, icono: 'calor' }), null);
  assert.ok(errorDeAvisoEspecial({ ...base, icono: 'volcan' }));
  assert.deepEqual(ICONOS_AVISO.map((i) => i.id), ['tormentas', 'tormentas-severas', 'lluvias-intensas', 'vientos-fuertes', 'granizo', 'inundacion', 'calor', 'frio']);
});

test('se genera la placa con cada ícono, sin captura', async () => {
  const pngs = new Map();
  for (const { id } of ICONOS_AVISO) {
    const png = await generateAvisoEspecial({ ...base, icono: id, tamano: 'feed' });
    assert.ok(png.length > 1000, id);
    pngs.set(id, png.toString('base64'));
  }
  // Cada ícono cambia la imagen (no queda siempre el de tormenta).
  assert.equal(new Set(pngs.values()).size, ICONOS_AVISO.length);
});
