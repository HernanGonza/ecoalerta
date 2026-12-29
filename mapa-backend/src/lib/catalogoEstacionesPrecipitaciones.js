/**
 * Catálogo de estaciones con coordenadas, para no cargar a mano la latitud y la longitud de cada estación de la planilla de lluvias:
 * SMN y SiNaRaMe y INTA/SIGA (las listas de sus módulos) y el SNIH (RMET y RHN, que se piden al sitio y quedan en caché).
 * `red` es la red de la planilla a la que corresponde (1 SMN, 2 INTA, 3 Automática).
 */
const { normalize } = require("./normalizeText");
const smn = require("./smnDatosAbiertos");
const sinarame = require("./sinarame");
const siga = require("./sigaInta");
const snih = require("./snihEstaciones");

// Nombres con los que la planilla llama a algunas del SMN (el del archivo del SMN es «Iguazú Aero»).
const ALIAS_SMN = { iguazu: ["puerto iguazu"] };

const entradas = (fuente, red, lista, alias = {}) => lista.map((e) => ({ nombre: e.nombre, lat: e.lat, lng: e.lng, fuente, red, alias: alias[e.clave] || [] }));

/** Las estaciones fijas (sin pedir nada a la red). */
function fijas() {
  return [
    ...entradas("SMN", 1, Object.values(smn.ESTACIONES).filter((e) => !/corrientes/i.test(e.nombre)), ALIAS_SMN),
    ...entradas("INTA", 2, Object.values(siga.ESTACIONES).map((e) => ({ ...e, nombre: e.nombre.split(" - ")[0] })).filter((e, i, a) => a.findIndex((x) => x.nombre === e.nombre) === i)),
    ...entradas("SiNaRaMe", 3, Object.values(sinarame.ESTACIONES)),
  ];
}

/** Todas: las fijas y las del SNIH (si el SNIH no responde, siguen las fijas). */
async function catalogo() {
  const lista = fijas();
  for (const r of ["rmet", "rhn"]) {
    try { lista.push(...entradas("SNIH", 3, await snih.estacionesDeRed(r))); } catch (e) { console.error(`[catálogo estaciones] SNIH ${r}:`, e.message); }
  }
  return lista;
}

/** «Aero», «(Aero)», «(Corrientes)» y los puntos no cuentan para comparar nombres. */
const base = (s) => normalize(String(s || "").replace(/\([^)]*\)/g, " ")).toLowerCase().replace(/\baero(estacion)?\b/g, " ").replace(/[.]/g, "").replace(/\s+/g, " ").trim();
const claves = (e) => [...new Set([e.nombre, ...String(e.nombre).split(/\s*[,]\s*|\s+-\s+/), ...e.alias].map(base).filter(Boolean))];

/** Las que coinciden con el texto (nombre o parte del nombre), para el buscador. */
function buscar(lista, q) {
  const t = base(q);
  if (t.length < 2) return [];
  return lista.filter((e) => claves(e).some((k) => k.includes(t)) || base(e.nombre).includes(t)).slice(0, 25);
}

/**
 * La coordenada de UNA estación de la planilla (nombre + red), o null si no hay una coincidencia clara: el nombre tiene que ser el
 * mismo (sin «Aero» ni paréntesis), de la misma red de preferencia; si hay varias y quedan a más de 1 km, no se adivina.
 */
function coincidencia(nombre, red, lista) {
  const k = base(nombre);
  if (!k) return null;
  const pideAero = /aero/i.test(nombre);
  let c = lista.filter((e) => claves(e).includes(k));
  if (!c.length) return null;
  const mismaRed = c.filter((e) => e.red === Number(red));
  if (mismaRed.length) c = mismaRed;
  const conAero = c.filter((e) => /aero/i.test(e.nombre) === pideAero);
  if (conAero.length) c = conAero;
  const [a] = c;
  const lejos = c.some((e) => Math.abs(e.lat - a.lat) > 0.01 || Math.abs(e.lng - a.lng) > 0.01);
  return lejos ? null : { ...a, aproximada: a.red !== Number(red) };
}

module.exports = { catalogo, buscar, coincidencia, fijas };
