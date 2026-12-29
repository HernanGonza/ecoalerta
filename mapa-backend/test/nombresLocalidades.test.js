const test = require("node:test");
const assert = require("node:assert");
const { nombreCompleto, estacionDeRegistro } = require("../src/config/estacionAliases");
const { armarMunicipiosConPronostico } = require("../src/lib/municipios");
const { generarPlacaPronosticoFoto } = require("../src/lib/generatePronosticoFoto");

const COMPLETOS = ["POSADAS", "APÓSTOLES", "SAN JAVIER", "LEANDRO ALEM", "OBERÁ", "JARDÍN AMÉRICA", "ARISTÓBULO DEL VALLE", "SAN VICENTE", "MONTECARLO", "ELDORADO", "SAN PEDRO", "BERNARDO DE IRIGOYEN", "PUERTO IGUAZÚ"];
const ABREVIADOS = COMPLETOS.map((n) => ({ "LEANDRO ALEM": "L. N. ALEM", "ARISTÓBULO DEL VALLE": "A. DEL VALLE", "BERNARDO DE IRIGOYEN": "BDO. DE IRIGOYEN" }[n] || n));
const filas = (nombres) => nombres.map((LOCALIDAD, i) => ({ LOCALIDAD, TMIN: 12 + (i % 4), TMAX: 24 + (i % 5), CONDICION: "Despejado", ZONA: i < 4 ? "Sur" : i < 8 ? "Centro" : "Norte" }));

test("las abreviaturas se completan y lo que ya está completo no cambia", () => {
  assert.equal(nombreCompleto("BDO. DE IRIGOYEN"), "BERNARDO DE IRIGOYEN");
  assert.equal(nombreCompleto(" a. del valle "), "ARISTÓBULO DEL VALLE");
  assert.equal(nombreCompleto("L. N. ALEM"), "LEANDRO ALEM");
  assert.deepEqual(ABREVIADOS.map(nombreCompleto), COMPLETOS);
  assert.deepEqual(COMPLETOS.map(nombreCompleto), COMPLETOS);
});

test("el historial climático sigue guardando con el nombre de siempre, venga como venga", () => {
  assert.equal(estacionDeRegistro("BERNARDO DE IRIGOYEN"), "BDO. DE IRIGOYEN");
  assert.equal(estacionDeRegistro("A. DEL VALLE"), "A. DEL VALLE");
  assert.equal(estacionDeRegistro("LEANDRO ALEM"), "L. N. ALEM");
  assert.equal(estacionDeRegistro("POSADAS"), "POSADAS");
});

test("las 13 localidades se ubican en el mapa con el nombre completo y con el abreviado, y se muestran sin abreviar", () => {
  for (const nombres of [COMPLETOS, ABREVIADOS]) {
    const ms = armarMunicipiosConPronostico(filas(nombres));
    const oficiales = ms.filter((m) => m.esOficial);
    assert.equal(oficiales.length, 13, "las 13 son estaciones oficiales");
    assert.deepEqual([...new Set(ms.map((m) => m.estacionReferencia))].sort(), [...COMPLETOS].sort(), "la estación de referencia sale sin abreviar");
  }
});

test("la placa del mapa se arma con las 13 localidades, vengan con el nombre completo o abreviado", async () => {
  const completa = await generarPlacaPronosticoFoto({ forecastRows: filas(COMPLETOS), fondo: 6, etiqueta: "lluvia", tamano: "feed" });
  const abreviada = await generarPlacaPronosticoFoto({ forecastRows: filas(ABREVIADOS), fondo: 6, etiqueta: "lluvia", tamano: "feed" });
  assert.ok(completa.length > 1000);
  assert.equal(completa.toString("base64"), abreviada.toString("base64"), "las abreviadas se dibujan igual que las completas");
});
