import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { CIUDADES } from "../src/lib/informePlantillas.js";
import { DEPARTAMENTO_DE_CIUDAD, municipiosDelDepartamento, nombreConMunicipios } from "../src/lib/municipiosDelInforme.js";

const deptos = JSON.parse(readFileSync(new URL("../../mapa-backend/data/departamentos.json", import.meta.url), "utf8"));
const depto = (nombre) => deptos.find((d) => d.nombre === nombre);

test("cada ciudad del informe tiene su departamento, y ese departamento existe", () => {
  assert.deepEqual(Object.keys(DEPARTAMENTO_DE_CIUDAD).sort(), [...CIUDADES].sort());
  for (const id of Object.values(DEPARTAMENTO_DE_CIUDAD)) assert.ok(deptos.some((d) => String(d.id) === id), `departamento ${id}`);
  assert.equal(new Set(Object.values(DEPARTAMENTO_DE_CIUDAD)).size, 13, "las 13 ciudades caen en 13 departamentos distintos");
});

test("se aclara el municipio cuando se llama distinto al departamento", () => {
  assert.equal(nombreConMunicipios(depto("Capital")), "Capital (Posadas)");
  assert.equal(nombreConMunicipios(depto("Cainguás")), "Cainguás (Aristóbulo del Valle)");
  assert.equal(nombreConMunicipios(depto("San Ignacio")), "San Ignacio (Jardín América)");
  assert.equal(nombreConMunicipios(depto("Guaraní")), "Guaraní (San Vicente)");
  assert.equal(nombreConMunicipios(depto("General Manuel Belgrano")), "General Manuel Belgrano (Bernardo de Irigoyen)");
  assert.equal(nombreConMunicipios(depto("Iguazú")), "Iguazú (Puerto Iguazú)");
});

test("no se repite el nombre cuando coincide, ni se inventa nada donde no hay ciudad del informe", () => {
  for (const n of ["Apóstoles", "San Javier", "Oberá", "Montecarlo", "Eldorado", "San Pedro", "Leandro N. Alem"]) assert.equal(nombreConMunicipios(depto(n)), n, n);
  for (const n of ["Candelaria", "Concepción", "Libertador General San Martín", "25 de Mayo"]) assert.deepEqual(municipiosDelDepartamento(depto(n)), [], n);
  assert.deepEqual(municipiosDelDepartamento(null), []);
});
