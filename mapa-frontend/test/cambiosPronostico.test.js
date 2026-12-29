import assert from "node:assert/strict";
import test from "node:test";
import { calcularCambios } from "../src/lib/cambiosPronostico.js";

const fila = (LOCALIDAD, TMIN = 12, TMAX = 24) => ({ LOCALIDAD, TMIN, TMAX, CONDICION: "Despejado", ZONA: "Norte" });

test("lo publicado con nombres abreviados no figura como localidad nueva y quitada", () => {
  const publicadas = [fila("BDO. DE IRIGOYEN"), fila("A. DEL VALLE"), fila("L. N. ALEM"), fila("POSADAS")];
  const editadas = [fila("BERNARDO DE IRIGOYEN"), fila("ARISTÓBULO DEL VALLE"), fila("LEANDRO ALEM"), fila("POSADAS")];
  assert.deepEqual(calcularCambios(editadas, publicadas), []);
});

test("sigue marcando los cambios de verdad, también en las localidades que cambiaron de nombre", () => {
  const publicadas = [fila("BDO. DE IRIGOYEN", 12, 24), fila("POSADAS")];
  const editadas = [fila("BERNARDO DE IRIGOYEN", 10, 24), fila("POSADAS"), fila("OBERÁ")];
  const c = calcularCambios(editadas, publicadas);
  assert.deepEqual(c.map((x) => [x.localidad, x.campo]), [["BERNARDO DE IRIGOYEN", "TMIN"], ["OBERÁ", "nueva"]]);
});
