import { CIUDADES } from "./informePlantillas.js";

/**
 * Los municipios que salen en los informes (las 13 ciudades de «Previsión del tiempo») y a qué departamento pertenecen. El ensamble trabaja por
 * departamento y el informe por municipio: con esto el pronosticador ve a simple vista dónde cae cada uno («Cainguás (Aristóbulo del Valle)»).
 * Los ids son los de mapa-backend/data/departamentos.json; el cruce se verificó con la ubicación de cada municipio dentro de los polígonos.
 * Cuatro departamentos (Candelaria, Concepción, Libertador General San Martín y 25 de Mayo) no tienen ninguna ciudad en el informe.
 */
export const DEPARTAMENTO_DE_CIUDAD = {
  "POSADAS": "4", // Capital
  "APÓSTOLES": "1",
  "SAN JAVIER": "15",
  "LEANDRO ALEM": "11", // Leandro N. Alem
  "OBERÁ": "13",
  "JARDÍN AMÉRICA": "14", // San Ignacio
  "ARISTÓBULO DEL VALLE": "2", // Cainguás
  "SAN VICENTE": "8", // Guaraní
  "MONTECARLO": "12",
  "ELDORADO": "6",
  "SAN PEDRO": "16",
  "BERNARDO DE IRIGOYEN": "7", // General Manuel Belgrano
  "PUERTO IGUAZÚ": "9", // Iguazú
};

const MINUSCULAS = new Set(["de", "del", "la", "las", "los"]);
const titulo = (t) => t.toLocaleLowerCase("es-AR").split(" ").map((p, i) => (i && MINUSCULAS.has(p) ? p : p.charAt(0).toLocaleUpperCase("es-AR") + p.slice(1))).join(" ");
// «Leandro N. Alem» y «Leandro Alem», «Oberá» y «OBERÁ»… son el mismo nombre: no se repite entre paréntesis.
const clave = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\b[a-z]\.\s*/g, "").replace(/\s+/g, " ").trim();

/** Los municipios del informe que caen en este departamento (con el nombre como se lee en el informe), en el orden del informe. Sin los que se llaman igual que el departamento. */
export function municipiosDelDepartamento(depto) {
  if (!depto) return [];
  return CIUDADES.filter((c) => DEPARTAMENTO_DE_CIUDAD[c] === String(depto.id)).map(titulo).filter((m) => clave(m) !== clave(depto.nombre));
}

/** «Cainguás (Aristóbulo del Valle)»; si no hay nada que aclarar, sólo el nombre del departamento. */
export function nombreConMunicipios(depto) {
  const m = municipiosDelDepartamento(depto);
  return m.length ? `${depto.nombre} (${m.join(", ")})` : depto.nombre;
}
