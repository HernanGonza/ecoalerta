// Lo publicado antes de que los nombres dejaran de abreviarse trae «BDO. DE IRIGOYEN» y compañía: se comparan por el nombre completo para que no figuren como localidades nuevas y quitadas.
const COMPLETO = { "BDO. DE IRIGOYEN": "BERNARDO DE IRIGOYEN", "A. DEL VALLE": "ARISTÓBULO DEL VALLE", "L. N. ALEM": "LEANDRO ALEM" };
const clave = (n) => { const t = String(n ?? "").trim().toUpperCase(); return COMPLETO[t] || t; };

/** Diferencias entre lo editado y lo último publicado, por localidad. */
export function calcularCambios(editadas, publicadas) {
  if (!publicadas) return null;
  const prev = new Map(publicadas.map((r) => [clave(r.LOCALIDAD), r]));
  const cambios = [];
  for (const row of editadas) {
    const antes = prev.get(clave(row.LOCALIDAD));
    if (!antes) {
      cambios.push({ localidad: row.LOCALIDAD, campo: "nueva", de: "—", a: "fila nueva" });
      continue;
    }
    for (const campo of ["TMIN", "TMAX", "CONDICION", "ZONA"]) {
      if (String(antes[campo] ?? "").trim() !== String(row[campo] ?? "").trim()) {
        cambios.push({
          localidad: row.LOCALIDAD,
          campo,
          de: String(antes[campo] ?? "—"),
          a: String(row[campo] ?? "—"),
        });
      }
    }
  }
  const actuales = new Set(editadas.map(row => clave(row.LOCALIDAD)));
  for (const row of publicadas) {
    if (!actuales.has(clave(row.LOCALIDAD))) {
      cambios.push({ localidad: row.LOCALIDAD, campo: "localidad", de: "incluida", a: "quitada del pronóstico" });
    }
  }
  return cambios;
}
