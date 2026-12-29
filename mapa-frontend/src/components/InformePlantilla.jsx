import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, ChevronLeft } from "lucide";
import Icono from "./Icono";
import CampoFecha from "./CampoFecha";
import { Etiqueta, Linea, Texto, Condicion } from "./InformePronostico";
import * as api from "../api";
import { confirmar } from "../lib/ui";
import { disponibilidad } from "../lib/informeHorarios";
import { borradorNuevo, BOTONES_ACTIVOS, ZONAS_ORDEN, ROTULO_TEMP, CORTO_TEMP, botonDe, nombreDeBoton, fechaDia, fechaCorta, nombreDia, problemasV2, textoRango, diaSemana, textoVigencia } from "../lib/informePlantillas";
import "../pages/ensamble.css"; // el cajón lateral (.ens-cajon) y los pasos son los mismos del resto de los informes

/**
 * Cajón de los informes con plantilla (5 botones, 3 plantillas: ver lib/informePlantillas.js). Empieza en la pantalla de elección
 * y, según el botón, arma los pasos: datos del informe → por cada uno de los 3 días (texto y zonas, ciudades) → revisión y PDF.
 * Los campos que no corresponden a la plantilla (por ejemplo la máxima de un informe nocturno) directamente no aparecen.
 */
const Rango = ({ texto, r, base, set, unidad, hasta = true }) => <div className="ens-par pron-temps">
  <Linea texto={hasta ? `${texto} · desde` : texto} valor={r.desde} alCambiar={(v) => set(`${base}.desde`, v)} inputMode="numeric" aria-label={`${texto} desde`} />
  {hasta && <Linea texto={`hasta${unidad ? ` (${unidad})` : ""}`} valor={r.hasta} alCambiar={(v) => set(`${base}.hasta`, v)} inputMode="numeric" aria-label={`${texto} hasta`} placeholder="igual si es uno solo" />}
</div>;

function Elegir({ alElegir }) {
  const grupos = [...new Set(BOTONES_ACTIVOS.map((x) => x.grupo))];
  // Cada informe se habilita a su hora (hora de Argentina): se vuelve a mirar cada 30 s para que se active solo, sin recargar.
  const [, setTic] = useState(0);
  useEffect(() => { const t = setInterval(() => setTic((n) => n + 1), 30000); return () => clearInterval(t); }, []);
  return <>
    <p className="paso__ayuda">Elegí el informe que vas a armar. Cada uno tiene su vigencia y sus datos; el sistema te pide sólo lo que corresponde. Cada informe se habilita a su hora.</p>
    {grupos.map((g) => <section key={g} className="pron-elegir" aria-label={g}>
      <h3>{g}</h3>
      {BOTONES_ACTIVOS.filter((x) => x.grupo === g).map((x) => { const d = disponibilidad(x.id); return <button key={x.id} type="button" className="pron-elegir__boton" disabled={!d.abierto} title={d.abierto ? undefined : d.texto} onClick={() => alElegir(x.id)}>
        <strong>{x.nombre}{d.badge && <em className={`pron-badge${d.abierto ? " pron-badge--abierto" : ""}`}>{d.badge}</em>}</strong><span>{x.resumen}</span>
      </button>; })}
    </section>)}
  </>;
}

function PasoDatos({ b, set }) {
  const x = botonDe(b.boton), dom = diaSemana(b.fecha) === 0, mal = x.domingo && !dom; // los informes diarios valen también el domingo; sólo los (desactivados) del domingo exigen ese día
  return <>
    <p className="paso__ayuda">Estás armando el <strong>{nombreDeBoton(b.boton)}</strong>. Los tres días se calculan solos a partir del día de trabajo; la vigencia la escribís vos.</p>
    <CampoFecha label="Día de trabajo" value={b.fecha} onChange={(v) => v && set("fecha", v)} />
    {mal && <p className="paso-aviso" role="alert">{`Este es un informe de domingo y el día elegido es ${nombreDia(b.fecha).toLowerCase()}.`} Cambiá el día o elegí otro informe.</p>}
    <Linea texto="Vigencia (sale en el encabezado como «VIGENCIA: …»)" valor={textoVigencia(b)} alCambiar={(v) => set("vigencia.texto", v)} placeholder="hasta las 12 horas del 20/12/2026" maxLength={200} />
    <p className="paso-nota">Viene sugerida según el informe; cambiala si corresponde. Lo que escribas es lo que sale en el PDF y en los Word.</p>
    <ul className="paso-lista">
      <li>Sale a las <strong>{b.emision} h</strong></li>
      <li>Días del pronóstico: <strong>{b.dias.map((d) => fechaDia(d.fecha)).join(" · ")}</strong></li>
    </ul>
    {b.plantilla === "C" && <p className="paso-nota">Este informe sale a las 00 h: el día de trabajo es el día en que se arma, y su primer día de pronóstico es el siguiente.</p>}
  </>;
}

/** Las alertas meteorológicas de una fecha (ver /pronostico/alertas-del-dia) y el departamento de cada ciudad; se refresca cada minuto. */
function useAlertasDelDia(fecha) {
  const [est, setEst] = useState({ cargando: true, alertas: [], ciudades: {}, error: "" });
  useEffect(() => {
    let vivo = true;
    const leer = () => api.getAlertasDelDia(fecha).then((d) => vivo && setEst({ cargando: false, alertas: d.alertas, ciudades: d.ciudades || {}, error: "" })).catch((e) => vivo && setEst({ cargando: false, alertas: [], ciudades: {}, error: e.message }));
    setEst((s) => ({ ...s, cargando: true })); leer();
    const t = setInterval(leer, 60000);
    return () => { vivo = false; clearInterval(t); };
  }, [fecha]);
  return est;
}

/**
 * El campo «Alertas» de un día: ofrece las alertas meteorológicas que rigen en ESA fecha (la del día de trabajo o, en el informe de la
 * noche, la de mañana) con su color y nombre, para tildarlas; así el informe y «Alertas meteorológicas» siempre dicen lo mismo.
 * El texto sigue siendo editable. Cada alerta tildada es una línea del texto.
 */
function CampoAlertas({ fecha, valor, alCambiar }) {
  const est = useAlertasDelDia(fecha);
  const lineas = String(valor || "").split("\n").map((l) => l.trim()).filter(Boolean);
  const puesta = (a) => lineas.includes(a.texto);
  const alternar = (a) => alCambiar((puesta(a) ? lineas.filter((l) => l !== a.texto) : [...lineas, a.texto]).join("\n"));
  const faltan = est.alertas.filter((a) => !puesta(a));
  return <div className="alertas-dia">
    <strong className="alertas-dia__titulo">Alertas del {fechaDia(fecha)}</strong>
    {est.cargando && !est.alertas.length ? <small>Buscando las alertas de esa fecha…</small>
      : est.error ? <small role="alert">No se pudieron leer las alertas ({est.error}). Podés escribirlas a mano.</small>
      : !est.alertas.length ? <small>No hay alertas meteorológicas para esa fecha. Si hay una que no aparece, escribila abajo.</small>
      : <ul>{est.alertas.map((a) => <li key={a.id}><label className="alertas-dia__op" style={{ "--nivel": a.color }}>
          <input type="checkbox" checked={puesta(a)} onChange={() => alternar(a)} />
          <span><strong>{a.nombre}</strong>{a.origen === "smn" && <em> · del SMN, todavía sin publicar</em>}<small>{a.detalle}</small></span></label></li>)}</ul>}
    {faltan.length > 0 && !est.error && <small className="alertas-dia__falta" role="status">⚠ {faltan.length === 1 ? "Hay una alerta de esa fecha que no está en el informe." : `Hay ${faltan.length} alertas de esa fecha que no están en el informe.`}</small>}
    <Texto texto="Alertas (texto del informe)" valor={valor} alCambiar={alCambiar} filas={2} placeholder="------ (si no hay alertas, dejalo vacío)" />
  </div>;
}

function PasoDia({ b, i, set }) {
  const d = b.dias[i], base = `dias.${i}`;
  return <>
    <p className="paso__ayuda">{d.hoy ? "Para lo que resta del día. " : ""}Las temperaturas se cargan como rango (de un mínimo a un máximo); si es un solo valor, dejá «hasta» vacío.</p>
    <Texto texto="Texto del día" valor={d.resumen} alCambiar={(v) => set(`${base}.resumen`, v)} filas={4} placeholder="Un sistema de alta presión permite el ingreso de aire frío…" />
    {ZONAS_ORDEN.map((z) => <section key={z} className="ens-tarjeta-informe"><h3>Zona {z}</h3>
      {d.temps.map((t) => <Rango key={t} texto={ROTULO_TEMP[t]} r={d.zonas[z][t]} base={`${base}.zonas.${z}.${t}`} set={set} unidad="°C" />)}
    </section>)}
    <section className="ens-tarjeta-informe"><h3>Toda la provincia</h3>
      <Rango texto="Humedad" r={d.humedad} base={`${base}.humedad`} set={set} unidad="%" />
      {d.presion && <Rango texto="Presión atmosférica" r={d.presionRango} base={`${base}.presionRango`} set={set} unidad="hPa" />}
      <Linea texto="Precipitaciones" valor={d.precipitaciones} alCambiar={(v) => set(`${base}.precipitaciones`, v)} placeholder="Sin probabilidades" />
      <Linea texto="Vientos" valor={d.vientos} alCambiar={(v) => set(`${base}.vientos`, v)} placeholder="3 a 15 km/h, del sector sur" />
      <CampoAlertas fecha={d.fecha} valor={d.alertas} alCambiar={(v) => set(`${base}.alertas`, v)} />
    </section>
  </>;
}

// Lo que sale en la columna «alerta» de cada ciudad: el color de la alerta que le toca (o «s/a»).
const NIVEL_CORTO = { Amarillo: "Amarilla", Naranja: "Naranja", Rojo: "Roja" };
const ORDEN_NIVEL = { Amarillo: 1, Naranja: 2, Rojo: 3 };
const OPCIONES_ALERTA = ["s/a", "Amarilla", "Naranja", "Roja"];

// Según las alertas de esa fecha, qué le toca a cada ciudad (por el departamento en el que está): la de mayor nivel.
const alertaSugerida = (est, ciudad) => {
  const dep = est.ciudades[ciudad];
  const a = est.alertas.filter((x) => dep && x.departamentos.includes(dep)).sort((p, q) => ORDEN_NIVEL[q.nivel] - ORDEN_NIVEL[p.nivel])[0];
  return a ? NIVEL_CORTO[a.nivel] : "s/a";
};

function PasoCiudades({ b, i, set }) {
  const d = b.dias[i], base = `dias.${i}`;
  const est = useAlertasDelDia(d.fecha);
  const sugerida = (ciudad) => alertaSugerida(est, ciudad);
  const hayDatos = !est.cargando && !est.error;
  const distintas = hayDatos ? d.ciudades.filter((c) => (String(c.alerta || "").trim() || "s/a") !== sugerida(c.ciudad)) : [];
  return <>
    <p className="paso__ayuda">Las 13 ciudades de {fechaDia(d.fecha)}: {d.temps.map((t) => ROTULO_TEMP[t].toLowerCase()).join(", ").replace(/, ([^,]*)$/, " y $1")}, estado del tiempo y alerta. En la alerta, «s/a» es sin alerta.</p>
    <div className="alertas-dia">
      {est.error ? <small role="alert">No se pudieron leer las alertas ({est.error}): elegí la alerta de cada ciudad a mano.</small>
        : est.cargando ? <small>Buscando las alertas de esa fecha…</small>
        : <small>{est.alertas.length ? <>Alertas de esa fecha: {est.alertas.map((a) => a.nombre.toLowerCase()).join(" · ")}.</> : "No hay alertas meteorológicas para esa fecha."}</small>}
      {distintas.length > 0 && <div className="alertas-dia__acciones">
        <small className="alertas-dia__falta" role="status">⚠ {distintas.length === 1 ? "Una ciudad no coincide" : `${distintas.length} ciudades no coinciden`} con las alertas de esa fecha.</small>
        <button type="button" className="btn" onClick={() => set(`${base}.ciudades`, d.ciudades.map((c) => ({ ...c, alerta: sugerida(c.ciudad) })))}>Completar según las alertas</button>
      </div>}
    </div>
    <div className="pron-localidades">
      {d.ciudades.map((c, k) => <section key={c.ciudad} className="ens-tarjeta-informe"><h3>{c.ciudad}</h3>
        <div className="ens-par pron-temps">{d.temps.map((t) => <Linea key={t} texto={`${CORTO_TEMP[t]} (°C)`} valor={c[t]} alCambiar={(v) => set(`${base}.ciudades.${k}.${t}`, v)} inputMode="numeric" aria-label={`${CORTO_TEMP[t]} ${c.ciudad}`} />)}</div>
        <Condicion valor={c.condicion} alCambiar={(v) => set(`${base}.ciudades.${k}.condicion`, v)} texto={`Estado del tiempo en ${c.ciudad}`} />
        <Etiqueta texto="Alerta">
          <select className="paso-select" value={String(c.alerta || "").trim() || "s/a"} onChange={(e) => set(`${base}.ciudades.${k}.alerta`, e.target.value)}>
            {[...OPCIONES_ALERTA, ...(OPCIONES_ALERTA.includes(String(c.alerta || "").trim() || "s/a") ? [] : [c.alerta])].map((o) => <option key={o} value={o}>{o === "s/a" ? "s/a (sin alerta)" : o}</option>)}
          </select>
        </Etiqueta>
        {hayDatos && (String(c.alerta || "").trim() || "s/a") !== sugerida(c.ciudad) && <small className="alertas-dia__falta">⚠ Según las alertas de esa fecha, a {c.ciudad} le toca: {sugerida(c.ciudad)}.</small>}
      </section>)}
    </div>
  </>;
}

// --- vista agrupada: lo mismo, pero ordenado por tipo de dato (los 3 textos, las 3 zonas, las ciudades con los 3 días en una línea) ---
const diaCorto = (f) => `${nombreDia(f)} ${fechaCorta(f).slice(0, 5)}`;

function PasoTextosJuntos({ b, set }) {
  return <>
    <p className="paso__ayuda">El texto de cada uno de los tres días, con la humedad, las precipitaciones, los vientos y las alertas. Las temperaturas se cargan en los pasos siguientes.</p>
    {b.dias.map((d, i) => { const base = `dias.${i}`; return <section key={d.fecha} className="ens-tarjeta-informe"><h3>{fechaDia(d.fecha)}</h3>
      <Texto texto="Texto del día" valor={d.resumen} alCambiar={(v) => set(`${base}.resumen`, v)} filas={4} placeholder="Un sistema de alta presión permite el ingreso de aire frío…" />
      <Rango texto="Humedad" r={d.humedad} base={`${base}.humedad`} set={set} unidad="%" />
      {d.presion && <Rango texto="Presión atmosférica" r={d.presionRango} base={`${base}.presionRango`} set={set} unidad="hPa" />}
      <Linea texto="Precipitaciones" valor={d.precipitaciones} alCambiar={(v) => set(`${base}.precipitaciones`, v)} placeholder="Sin probabilidades" />
      <Linea texto="Vientos" valor={d.vientos} alCambiar={(v) => set(`${base}.vientos`, v)} placeholder="3 a 15 km/h, del sector sur" />
      <CampoAlertas fecha={d.fecha} valor={d.alertas} alCambiar={(v) => set(`${base}.alertas`, v)} />
    </section>; })}
  </>;
}

function PasoZonasJuntas({ b, set }) {
  return <>
    <p className="paso__ayuda">Las temperaturas de cada zona para los tres días. Se cargan como rango (de un mínimo a un máximo); si es un solo valor, dejá «hasta» vacío.</p>
    {ZONAS_ORDEN.map((z) => <section key={z} className="ens-tarjeta-informe"><h3>Zona {z}</h3>
      {b.dias.map((d, i) => <div key={d.fecha} className="pron-dia"><strong>{fechaDia(d.fecha)}</strong>
        {d.temps.map((t) => <Rango key={t} texto={ROTULO_TEMP[t]} r={d.zonas[z][t]} base={`dias.${i}.zonas.${z}.${t}`} set={set} unidad="°C" />)}
      </div>)}
    </section>)}
  </>;
}

function PasoCiudadesJuntas({ b, set }) {
  const ests = [useAlertasDelDia(b.dias[0].fecha), useAlertasDelDia(b.dias[1].fecha), useAlertasDelDia(b.dias[2].fecha)];
  const alerta = (c) => String(c.alerta || "").trim() || "s/a";
  const hayDatos = (i) => !ests[i].cargando && !ests[i].error;
  const distintas = b.dias.map((d, i) => (hayDatos(i) ? d.ciudades.filter((c) => alerta(c) !== alertaSugerida(ests[i], c.ciudad)).length : 0));
  return <>
    <p className="paso__ayuda">Las 13 ciudades con los tres días juntos: en una sola línea las temperaturas de los tres días y debajo el estado del tiempo y la alerta de cada uno. En la alerta, «s/a» es sin alerta.</p>
    {b.dias.map((d, i) => distintas[i] > 0 && <div key={d.fecha} className="alertas-dia"><div className="alertas-dia__acciones">
      <small className="alertas-dia__falta" role="status">⚠ {fechaDia(d.fecha)}: {distintas[i] === 1 ? "una ciudad no coincide" : `${distintas[i]} ciudades no coinciden`} con las alertas de esa fecha.</small>
      <button type="button" className="btn" onClick={() => set(`dias.${i}.ciudades`, d.ciudades.map((c) => ({ ...c, alerta: alertaSugerida(ests[i], c.ciudad) })))}>Completar según las alertas</button>
    </div></div>)}
    <div className="pron-localidades">
      {b.dias[0].ciudades.map((c0, k) => <section key={c0.ciudad} className="ens-tarjeta-informe"><h3>{c0.ciudad}</h3>
        <div className="pron-ciudad-linea">
          {b.dias.map((d, i) => <div key={d.fecha} className="pron-ciudad-celda"><strong>{diaCorto(d.fecha)}</strong>
            <div className="ens-par pron-temps">{d.temps.map((t) => <Linea key={t} texto={CORTO_TEMP[t]} valor={d.ciudades[k][t]} alCambiar={(v) => set(`dias.${i}.ciudades.${k}.${t}`, v)} inputMode="numeric" aria-label={`${CORTO_TEMP[t]} ${c0.ciudad} ${diaCorto(d.fecha)}`} />)}</div>
          </div>)}
        </div>
        <div className="pron-ciudad-linea">
          {b.dias.map((d, i) => { const c = d.ciudades[k], sug = alertaSugerida(ests[i], c.ciudad); return <div key={d.fecha} className="pron-ciudad-celda"><strong>{diaCorto(d.fecha)}</strong>
            <Condicion valor={c.condicion} alCambiar={(v) => set(`dias.${i}.ciudades.${k}.condicion`, v)} texto={`Estado del tiempo en ${c.ciudad} ${diaCorto(d.fecha)}`} />
            <Etiqueta texto="Alerta">
              <select className="paso-select" value={alerta(c)} onChange={(e) => set(`dias.${i}.ciudades.${k}.alerta`, e.target.value)}>
                {[...OPCIONES_ALERTA, ...(OPCIONES_ALERTA.includes(alerta(c)) ? [] : [c.alerta])].map((o) => <option key={o} value={o}>{o === "s/a" ? "s/a (sin alerta)" : o}</option>)}
              </select>
            </Etiqueta>
            {hayDatos(i) && alerta(c) !== sug && <small className="alertas-dia__falta">⚠ Según las alertas, le toca: {sug}.</small>}
          </div>; })}
        </div>
      </section>)}
    </div>
  </>;
}

function PasoRevision({ b, problemas, esNuevo, alGuardar, guardando }) {
  const [estado, setEstado] = useState({ trabajando: "", error: "" });
  async function pdf(accion) {
    const viejo = accion.endsWith("-viejo"), tipo = accion.replace("-viejo", "");
    setEstado({ trabajando: tipo === "ver" ? "Armando el PDF…" : tipo === "docx" ? "Armando el .docx…" : tipo === "rtf" ? "Armando el .rtf…" : "Preparando la descarga…", error: "" });
    try {
      const blob = await (tipo === "docx" ? api.generarInformeDocxPronostico(b, viejo) : tipo === "rtf" ? api.generarInformeRtfPronostico(b, viejo) : api.generarInformePdf(b)), url = URL.createObjectURL(blob);
      if (tipo === "ver") window.open(url, "_blank", "noopener");
      else { const a = Object.assign(document.createElement("a"), { href: url, download: `PREVISION DEL TIEMPO ${b.fecha} ${nombreDeBoton(b.boton)}${viejo ? " (formato viejo)" : ""}.${tipo === "docx" ? "docx" : tipo === "rtf" ? "rtf" : "pdf"}` }); document.body.append(a); a.click(); a.remove(); }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setEstado({ trabajando: "", error: "" });
    } catch (e) { setEstado({ trabajando: "", error: e.message }); }
  }
  return <>
    <p className="paso__ayuda">Revisá los datos contra lo que escribiste: el PDF sale cifrado y con marca de agua; el Word (.docx) y el RTF son editables, sin marca, para los medios. La publicación en los mapas se define más adelante.</p>
    {problemas.length ? <div className="paso-aviso" role="status"><strong>Falta revisar ({problemas.length}):</strong><ul className="ens-problemas">{problemas.slice(0, 8).map((x) => <li key={x}>{x}</li>)}</ul>{problemas.length > 8 && <small>…y {problemas.length - 8} más.</small>}</div>
      : <p className="paso-aviso ens-ok" role="status">Informe completo.</p>}
    <div className="ens-hoja" aria-label="Resumen del informe">
      <h3>PREVISIÓN DEL TIEMPO PARA LA PROVINCIA DE MISIONES</h3>
      <p><strong>VIGENCIA: {textoVigencia(b)}</strong> · {nombreDeBoton(b.boton)}</p>
      {b.dias.map((d) => <table key={d.fecha}><caption>{fechaDia(d.fecha)}</caption><thead><tr><th>ZONA</th>{d.temps.map((t) => <th key={t}>{ROTULO_TEMP[t].replace("Temperaturas ", "").toUpperCase()}</th>)}</tr></thead><tbody>
        {ZONAS_ORDEN.map((z) => <tr key={z}><th>{z.toUpperCase()}</th>{d.temps.map((t) => <td key={t}>{textoRango(d.zonas[z][t]) || "—"}</td>)}</tr>)}
      </tbody></table>)}
    </div>
    {estado.error && <p className="paso-aviso" role="alert">{estado.error}</p>}
    {esNuevo && <p className="paso-aviso" role="status"><strong>Todavía no está guardado.</strong> La tarjeta del informe aparece en la pila cuando lo guardes.</p>}
    <div className="ens-acciones-informe">
      {esNuevo && <button type="button" className="btn btn--primary" disabled={guardando} onClick={alGuardar}>{guardando ? "Guardando…" : "Guardar informe"}</button>}
      <button type="button" className="btn" disabled={!!estado.trabajando} onClick={() => pdf("ver")}>{estado.trabajando || "Ver el PDF"}</button>
      <button type="button" className="btn" disabled={!!estado.trabajando} onClick={() => pdf("bajar")}>Descargar PDF</button>
      <button type="button" className="btn" disabled={!!estado.trabajando} onClick={() => pdf("docx")} title="Word editable, para que los medios armen sus notas">Descargar Word (.docx)</button>
      <button type="button" className="btn" disabled={!!estado.trabajando} onClick={() => pdf("rtf")} title="RTF editable, junto con el Word es lo que reciben los medios">Descargar RTF</button>
      <button type="button" className="btn" disabled={!!estado.trabajando} onClick={() => pdf("docx-viejo")} title="Word en el formato viejo de la DGAT">Word formato viejo (.docx)</button>
      <button type="button" className="btn" disabled={!!estado.trabajando} onClick={() => pdf("rtf-viejo")} title="RTF en el formato viejo de la DGAT">RTF formato viejo</button>
    </div>
  </>;
}

/** Los pasos del informe según su plantilla: datos, (texto y zonas + ciudades) × 3 días, revisión. */
export function pasosDe(b, modo = "dias") {
  if (modo === "juntos") {
    return [{ id: "datos", titulo: "Datos del informe" }, { id: "j-textos", titulo: "Texto de los 3 días" }, { id: "j-zonas", titulo: "Zonas · 3 días" }, { id: "j-ciudades", titulo: "Ciudades · 3 días" }, { id: "revision", titulo: "Revisión y PDF" }];
  }
  return [{ id: "datos", titulo: "Datos del informe" },
    ...b.dias.flatMap((d, i) => [{ id: `dia${i}`, titulo: `${fechaDia(d.fecha)} · texto y zonas`, i }, { id: `ciu${i}`, titulo: `${fechaDia(d.fecha)} · ciudades`, i }]),
    { id: "revision", titulo: "Revisión y PDF" }];
}

// La vista de carga es una preferencia de cada persona (en este navegador): «dias» (un día por vez) o «juntos» (agrupada por tipo de dato).
const CLAVE_VISTA = "informe-pronostico-vista";
function useVistaCarga() {
  const [modo, setModo] = useState(() => { try { return localStorage.getItem(CLAVE_VISTA) === "juntos" ? "juntos" : "dias"; } catch { return "dias"; } });
  const cambiar = (m) => { setModo(m); try { localStorage.setItem(CLAVE_VISTA, m); } catch { /* sin almacenamiento: vale sólo por esta sesión */ } };
  return [modo, cambiar];
}

/** `elegir`: muestra la pantalla de los 5 botones (informe nuevo); `informe`: el que se está armando. */
export default function InformePlantilla({ informe, elegir, alElegir, abierto, onCerrar, paso, setPaso, setCampo, reemplazar, guardado, alGuardar: guardarSinPreguntar, guardando, alCambiarTipo, alNuevo = null, alCancelar = null }) {
  const alGuardar = async () => {
    if (await confirmar({ titulo: "¿Guardar el informe?", texto: "Se crea la tarjeta en la pila de informes. Después lo podés seguir editando.", confirmar: "Guardar" })) guardarSinPreguntar();
  };
  const b = informe?.borrador;
  const [vista, setVista] = useVistaCarga();
  const pasos = useMemo(() => (b ? pasosDe(b, vista) : []), [b?.boton, vista]); // eslint-disable-line react-hooks/exhaustive-deps
  const cuerpo = useRef(null);
  const problemas = useMemo(() => (b ? problemasV2(b) : []), [b]);
  useEffect(() => { cuerpo.current?.scrollTo({ top: 0 }); }, [paso, informe?.id, elegir]);
  const clases = `ens-cajon ens-cajon--ancho${abierto ? " ens-cajon--abierto" : ""}`;
  const inerte = abierto ? {} : { inert: "" };

  if (elegir || !b) {
    return <aside id="ens-cajon" className={clases} aria-label="Informe de pronóstico" {...inerte}>
      <header className="ens-cajon-cab"><div><h2>Informe nuevo</h2><p>¿Cuál vas a armar?</p></div><div className="ens-cajon-acciones">{alCancelar && <button type="button" className="btn-link" onClick={alCancelar}>Cancelar</button>}<button type="button" className="btn-link" onClick={onCerrar}>Ocultar</button></div></header>
      <div className="ens-cajon-cuerpo" ref={cuerpo}><div className="paso"><h3 className="ens-cajon-titulo">Tipo de informe</h3><Elegir alElegir={alElegir} /></div></div>
    </aside>;
  }

  const p = pasos[Math.min(paso, pasos.length - 1)], ultimo = paso === pasos.length - 1, esNuevo = informe.id == null;
  async function vaciar() {
    if (await confirmar({ titulo: "¿Vaciar este informe?", texto: "Se borra todo lo escrito en este informe.", confirmar: "Vaciar", peligro: true })) { reemplazar(borradorNuevo(b.boton, b.fecha)); setPaso(0); }
  }
  // Al cambiar de vista se conserva el extremo en el que se estaba (datos o revisión); en el medio se va al primer paso de carga.
  function cambiarVista(m) {
    if (m === vista) return;
    setVista(m);
    setPaso(paso === 0 ? 0 : ultimo ? pasosDe(b, m).length - 1 : 1);
  }
  const contenido = p.id === "datos" ? <PasoDatos b={b} set={setCampo} />
    : p.id === "j-textos" ? <PasoTextosJuntos b={b} set={setCampo} />
    : p.id === "j-zonas" ? <PasoZonasJuntas b={b} set={setCampo} />
    : p.id === "j-ciudades" ? <PasoCiudadesJuntas b={b} set={setCampo} />
    : p.id.startsWith("dia") ? <PasoDia b={b} i={p.i} set={setCampo} />
    : p.id.startsWith("ciu") ? <PasoCiudades b={b} i={p.i} set={setCampo} />
    : <PasoRevision b={b} problemas={problemas} esNuevo={esNuevo} alGuardar={alGuardar} guardando={guardando} />;
  const textoGuardado = esNuevo ? "Sin guardar: la tarjeta aparece cuando lo guardes, en el último paso" : guardado?.estado === "error" ? `No se pudo guardar: ${guardado.error}` : guardado?.estado === "guardando" ? "Guardando…" : guardado?.hora ? `Guardado ${guardado.hora}` : "Guardado";

  return <aside id="ens-cajon" className={clases} aria-label="Informe de pronóstico" {...inerte}>
    <header className="ens-cajon-cab">
      <div><h2>{esNuevo ? "Informe nuevo" : `Informe #${informe.id}`} · {nombreDeBoton(b.boton)}</h2><p className={!esNuevo && guardado?.estado === "error" ? "pron-guardado--error" : undefined} role="status">{fechaDia(b.dias[0].fecha)} · {textoGuardado}</p></div>
      <div className="ens-cajon-acciones">{esNuevo && <button type="button" className="btn-link" onClick={alCambiarTipo}>Cambiar tipo</button>}{alNuevo && !esNuevo && <button type="button" className="btn-link" onClick={alNuevo}>Informe nuevo</button>}{alCancelar && <button type="button" className="btn-link" onClick={alCancelar}>Cancelar</button>}<button type="button" className="btn-link" onClick={vaciar}>Vaciar</button><button type="button" className="btn-link" onClick={onCerrar}>Ocultar</button></div>
    </header>
    <div className="ens-cajon-cuerpo" ref={cuerpo}>
      <div className="paso-cabecera"><div className="paso-barra" role="progressbar" aria-label="Progreso" aria-valuemin={0} aria-valuemax={pasos.length} aria-valuenow={paso + 1}><i style={{ "--desde": `${(paso / pasos.length) * 100}%`, "--p": `${((paso + 1) / pasos.length) * 100}%` }} /></div>
        <div className="paso-cabecera__fila"><span className="paso-contador">Paso {paso + 1} de {pasos.length}</span>
        <div className="pron-vista" role="group" aria-label="Vista de carga"><span>Vista:</span>
          <button type="button" className={`btn btn--small${vista === "dias" ? " btn--primary" : ""}`} aria-pressed={vista === "dias"} onClick={() => cambiarVista("dias")} title="Un día por vez: texto y zonas, ciudades">Por día</button>
          <button type="button" className={`btn btn--small${vista === "juntos" ? " btn--primary" : ""}`} aria-pressed={vista === "juntos"} onClick={() => cambiarVista("juntos")} title="Agrupada: los 3 textos, las 3 zonas y las ciudades con los 3 días en una línea">Agrupada</button>
        </div></div></div>
      <div className="paso" key={p.id}><h3 className="ens-cajon-titulo">{p.titulo}</h3>{contenido}</div>
    </div>
    <footer className="ens-cajon-pie">
      <button type="button" className="btn btn--ghost" disabled={paso === 0} onClick={() => setPaso(paso - 1)}><Icono icono={ChevronLeft} size={16} /> Atrás</button>
      {!ultimo && <button type="button" className="btn btn--primary" onClick={() => setPaso(paso + 1)}>Siguiente <Icono icono={ChevronRight} size={16} /></button>}
      {ultimo && esNuevo && <button type="button" className="btn btn--primary" disabled={guardando} onClick={alGuardar}>{guardando ? "Guardando…" : "Guardar informe"}</button>}
    </footer>
  </aside>;
}
