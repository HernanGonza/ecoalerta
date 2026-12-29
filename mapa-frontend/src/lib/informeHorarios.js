/**
 * Cuándo se puede empezar a armar cada informe de «Previsión del tiempo»: sólo dentro de su horario de armado, que es ANTES de la hora
 * de salida (así nadie arma el informe de las 18 h a las 10 h, ni se queda sin tiempo). Sin dependencias: usa siempre la hora de
 * Argentina (no la de la computadora ni la del servidor).
 *
 * `dias`: los días de la semana (0 = domingo … 6 = sábado) en que EMPIEZA el horario. Si `hasta` es menor que `desde` el horario pasa
 * la medianoche y termina a esa hora del día siguiente (3° informe: de 21 h a 2 h; el que se abre un sábado dura hasta el domingo a las 2 h, y el del domingo hasta el lunes a las 2 h).
 * Los 3 informes diarios corren todos los días, domingo incluido, con el mismo horario. Los del domingo (do1 y do2) están desactivados y no figuran acá.
 */
const AR = "America/Argentina/Buenos_Aires";
const SEMANA = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export const HORARIOS = {
  ls1: { dias: [0, 1, 2, 3, 4, 5, 6], desde: "08:00", hasta: "13:00", texto: "todos los días, de 8:00 a 13:00" },
  ls2: { dias: [0, 1, 2, 3, 4, 5, 6], desde: "15:00", hasta: "20:00", texto: "todos los días, de 15:00 a 20:00" },
  ls3: { dias: [0, 1, 2, 3, 4, 5, 6], desde: "21:00", hasta: "02:00", texto: "todos los días desde las 21:00 hasta las 2:00 del día siguiente" },
};

const minutos = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

/** Día de la semana y minutos desde la medianoche, en Argentina, de un instante. */
export function ahoraART(fecha = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: AR, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(fecha).map((x) => [x.type, x.value]));
  return { dia: SEMANA[p.weekday], min: Number(p.hour) * 60 + Number(p.minute) };
}

/** ¿Se puede armar este informe ahora? `{ abierto, texto }`: `texto` dice cuándo se habilita. Un botón desconocido no se bloquea. */
export function disponibilidad(botonId, fecha = new Date()) {
  const h = HORARIOS[botonId];
  if (!h) return { abierto: true, texto: "", badge: "" };
  const { dia, min } = ahoraART(fecha), desde = minutos(h.desde), hasta = minutos(h.hasta);
  const abierto = hasta > desde
    ? h.dias.includes(dia) && min >= desde && min < hasta
    : (h.dias.includes(dia) && min >= desde) || (h.dias.includes((dia + 6) % 7) && min < hasta); // pasa la medianoche: la madrugada cuenta con el día que abrió
  return { abierto, texto: `Se habilita ${h.texto}`, badge: `Desde las ${h.desde.replace(/^0/, "")}` };
}
