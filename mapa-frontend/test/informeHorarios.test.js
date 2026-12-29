import assert from "node:assert/strict";
import test from "node:test";
import { disponibilidad } from "../src/lib/informeHorarios.js";
import { BOTONES, BOTONES_ACTIVOS, botonDe, nombreDeBoton } from "../src/lib/informePlantillas.js";

// Hora de Argentina = UTC−3. 2026-12-16 es miércoles, 2026-12-19 sábado, 2026-12-20 domingo, 2026-12-21 lunes.
const art = (fecha, hhmm) => new Date(`${fecha}T${hhmm}:00-03:00`);
const abierto = (id, fecha, hhmm) => disponibilidad(id, art(fecha, hhmm)).abierto;

test("1° informe diario: de 8 a 13 h, todos los días", () => {
  assert.equal(abierto("ls1", "2026-12-16", "07:59"), false);
  assert.equal(abierto("ls1", "2026-12-16", "08:00"), true);
  assert.equal(abierto("ls1", "2026-12-16", "12:59"), true);
  assert.equal(abierto("ls1", "2026-12-16", "13:00"), false);
  assert.equal(abierto("ls1", "2026-12-20", "10:00"), true, "el domingo también hay 1° informe");
  assert.equal(abierto("ls1", "2026-12-20", "13:00"), false);
});

test("2° informe diario: de 15 a 20 h, todos los días", () => {
  assert.equal(abierto("ls2", "2026-12-16", "14:59"), false);
  assert.equal(abierto("ls2", "2026-12-16", "15:00"), true);
  assert.equal(abierto("ls2", "2026-12-16", "19:59"), true);
  assert.equal(abierto("ls2", "2026-12-16", "20:00"), false);
  assert.equal(abierto("ls2", "2026-12-20", "16:00"), true, "el domingo también hay 2° informe");
  assert.equal(abierto("ls2", "2026-12-20", "20:00"), false);
});

test("3° informe: desde las 21 h hasta las 2 h del día siguiente", () => {
  assert.equal(abierto("ls3", "2026-12-16", "20:59"), false);
  assert.equal(abierto("ls3", "2026-12-16", "21:00"), true);
  assert.equal(abierto("ls3", "2026-12-16", "23:59"), true);
  assert.equal(abierto("ls3", "2026-12-17", "00:30"), true, "madrugada del jueves: abrió el miércoles");
  assert.equal(abierto("ls3", "2026-12-17", "01:59"), true);
  assert.equal(abierto("ls3", "2026-12-17", "02:00"), false);
  assert.equal(abierto("ls3", "2026-12-19", "22:00"), true, "el sábado a la noche sigue siendo el 3° informe");
  assert.equal(abierto("ls3", "2026-12-20", "01:00"), true, "… y llega hasta el domingo a las 2");
  assert.equal(abierto("ls3", "2026-12-20", "20:59"), false);
  assert.equal(abierto("ls3", "2026-12-20", "22:00"), true, "el domingo a la noche también abre el 3° informe");
  assert.equal(abierto("ls3", "2026-12-21", "01:00"), true, "… y llega hasta el lunes a las 2");
  assert.equal(abierto("ls3", "2026-12-21", "02:00"), false);
});

test("los informes de domingo están desactivados: no se ofrecen, pero siguen definidos para los informes viejos", () => {
  assert.deepEqual(BOTONES_ACTIVOS.map((x) => x.id), ["ls1", "ls2", "ls3"]);
  assert.deepEqual(BOTONES.filter((x) => !x.activo).map((x) => x.id), ["do1", "do2"]);
  assert.equal(botonDe("do1").nombre, "1° informe", "un informe viejo del domingo se sigue pudiendo nombrar");
  assert.match(nombreDeBoton("do2"), /domingo/);
});

test("usa la hora de Argentina aunque la computadora esté en otra zona", () => {
  // 18:00 UTC del miércoles = 15:00 en Argentina: abre el 2° informe.
  assert.equal(disponibilidad("ls2", new Date("2026-12-16T18:00:00Z")).abierto, true);
  assert.equal(disponibilidad("ls2", new Date("2026-12-16T17:59:00Z")).abierto, false);
  assert.match(disponibilidad("ls1", art("2026-12-16", "05:00")).texto, /de 8:00 a 13:00/);
});

test("cada informe con horario trae el badge con la hora en que se habilita; los tres corren todos los días", () => {
  assert.equal(disponibilidad("ls1").badge, "Desde las 8:00");
  assert.equal(disponibilidad("ls2").badge, "Desde las 15:00");
  assert.equal(disponibilidad("ls3").badge, "Desde las 21:00");
  assert.equal(disponibilidad("ls1", art("2026-12-20", "05:00")).texto, "Se habilita todos los días, de 8:00 a 13:00");
});
