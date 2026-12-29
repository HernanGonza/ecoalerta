const test = require("node:test");
const assert = require("node:assert");
const { fijas, buscar, coincidencia } = require("../src/lib/catalogoEstacionesPrecipitaciones");

const snih = [
  { nombre: "Posadas", lat: -27.45, lng: -56.04, fuente: "SNIH", red: 3, alias: [] },
  { nombre: "El Soberbio, Aeroestación Yabotí", lat: -27.18, lng: -54.1, fuente: "SNIH", red: 3, alias: [] },
  { nombre: "El Soberbio", lat: -27.29, lng: -54.19, fuente: "SNIH", red: 3, alias: [] },
  { nombre: "Piray Miní, Valle Hermoso", lat: -26.35, lng: -54.49, fuente: "SNIH", red: 3, alias: [] },
  { nombre: "San Pedro-Araucaria", lat: -26.61, lng: -54.12, fuente: "SNIH", red: 3, alias: [] },
  { nombre: "San Pedro", lat: -26.63, lng: -54.08, fuente: "SNIH", red: 3, alias: [] },
];
const lista = [...fijas(), ...snih];

test("la misma ciudad en dos redes toma la coordenada de su red", () => {
  assert.equal(coincidencia("Posadas", 1, lista).fuente, "SMN");
  assert.equal(coincidencia("Posadas", 3, lista).fuente, "SNIH");
  assert.equal(coincidencia("Puerto Iguazú", 1, lista).fuente, "SMN");
  assert.equal(coincidencia("Cerro Azul", 2, lista).fuente, "INTA");
});
test("«(Aero)» elige la aeroestación y sin eso la de siempre; las partes del nombre del catálogo cuentan", () => {
  assert.equal(coincidencia("El Soberbio (Aero)", 3, lista).lat, -27.18);
  assert.equal(coincidencia("El Soberbio", 3, lista).lat, -27.29);
  assert.equal(coincidencia("Valle Hermoso", 3, lista).lat, -26.35);
  assert.equal(coincidencia("San Pedro", 3, lista).lat, -26.63);
});
test("sin coincidencia clara no se inventa nada; de otra red se marca como aproximada", () => {
  assert.equal(coincidencia("Santa Rita", 2, lista), null);
  assert.equal(coincidencia("Andresito Reserva", 3, lista), null);
  assert.equal(coincidencia("San Antonio", 2, lista).aproximada, true);
});
test("el buscador encuentra por parte del nombre y sin tildes", () => {
  assert.ok(buscar(lista, "iguazu").some((e) => e.fuente === "SMN"));
  assert.ok(buscar(lista, "valle herm").length === 1);
  assert.deepEqual(buscar(lista, "x"), []);
});
