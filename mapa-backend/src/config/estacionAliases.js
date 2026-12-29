/**
 * Las 13 localidades que reporta Alerta Temprana en el .docx usan
 * abreviaturas ("BDO. DE IRIGOYEN", "L. N. ALEM", "A. DEL VALLE") que no
 * coinciden textualmente con el nombre completo en el dataset de
 * municipios (data/municipios.json). Este mapa resuelve esa diferencia.
 *
 * Las claves están tal cual aparecen en el .docx; se comparan
 * normalizadas (sin tildes, mayúsculas) — ver src/lib/normalizeText.js.
 */
const ALIAS_ESTACION_A_MUNICIPIO = {
  "PUERTO IGUAZÚ": "PUERTO IGUAZU",
  "BDO. DE IRIGOYEN": "BERNARDO DE IRIGOYEN",
  "ELDORADO": "ELDORADO",
  "SAN PEDRO": "SAN PEDRO",
  "MONTECARLO": "MONTECARLO",
  "JARDÍN AMÉRICA": "JARDÍN AMERICA",
  "SAN VICENTE": "SAN VICENTE",
  "A. DEL VALLE": "ARISTOBULO DEL VALLE",
  "OBERÁ": "OBERA",
  "POSADAS": "POSADAS",
  "L. N. ALEM": "LEANDRO N. ALEM",
  "APÓSTOLES": "APOSTOLES",
  "SAN JAVIER": "SAN JAVIER",
  // Los nombres completos, como salen hoy de los informes diarios (los de arriba quedan para los pronósticos ya guardados y los .docx cargados a mano).
  "BERNARDO DE IRIGOYEN": "BERNARDO DE IRIGOYEN",
  "ARISTÓBULO DEL VALLE": "ARISTOBULO DEL VALLE",
  "LEANDRO ALEM": "LEANDRO N. ALEM",
};

/** Cada abreviatura de localidad y su nombre completo (el que se muestra en las placas, el mapa y los informes). */
const NOMBRE_COMPLETO = {
  "BDO. DE IRIGOYEN": "BERNARDO DE IRIGOYEN",
  "A. DEL VALLE": "ARISTÓBULO DEL VALLE",
  "L. N. ALEM": "LEANDRO ALEM",
};

/** El nombre de la localidad sin abreviar (en mayúsculas). Los que ya vienen completos quedan igual. */
const nombreCompleto = (nombre) => {
  const n = String(nombre ?? "").trim().replace(/\s+/g, " ").toUpperCase();
  return NOMBRE_COMPLETO[n] || n;
};

/**
 * Con qué nombre se guarda una localidad en el historial climático (registros_climaticos). Es el de siempre (el abreviado): si se guardara con el
 * nombre completo, la serie de cada localidad se partiría en dos (los días anteriores bajo un nombre y los nuevos bajo otro).
 */
const NOMBRE_EN_REGISTROS = Object.fromEntries(Object.entries(NOMBRE_COMPLETO).map(([abreviado, completo]) => [completo, abreviado]));
const estacionDeRegistro = (nombre) => { const n = nombreCompleto(nombre); return NOMBRE_EN_REGISTROS[n] || String(nombre ?? "").trim(); };

module.exports = { ALIAS_ESTACION_A_MUNICIPIO, NOMBRE_COMPLETO, nombreCompleto, estacionDeRegistro };
