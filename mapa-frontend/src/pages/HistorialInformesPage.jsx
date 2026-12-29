import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import BrandHeader from "../components/BrandHeader";
import VolverConfiguracion from "../components/VolverConfiguracion";
import CampoFecha from "../components/CampoFecha";
import Modal from "../components/Modal";
import * as api from "../apiHistorialInformes";
import { botonDe, fechaDia, hoyART, sumarDias, textoVigencia, textoRango, ZONAS_ORDEN, CORTO_TEMP } from "../lib/informePlantillas";
import { notificar } from "../lib/ui";
import "./precipitaciones.css"; // el estilo de <Modal>
import "./historialInformes.css";

/**
 * Historial de informes meteorológicos (módulo «Historial de informes», sólo lectura): todos los informes de «Previsión del tiempo» que se hicieron
 * (los 3 de cada día y los del domingo, aunque ya estén desactivados), en una tabla separada por día, con filtros. Al hacer clic en una fila se abre
 * el informe completo en un modal (los datos, o el PDF tal como sale).
 */
const AR = "America/Argentina/Buenos_Aires";
const fechaHora = (iso) => new Date(iso).toLocaleString("es-AR", { timeZone: AR, day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Cómo se llama el informe en la tabla: «1° informe», «2° informe · domingo» o «Formato anterior» (los hechos antes de los 5 botones). */
export function etiquetaInforme(r) {
  const x = r.boton && botonDe(r.boton);
  if (!x) return "Formato anterior";
  return x.grupo === "Domingo" ? `${x.nombre} · domingo` : x.nombre;
}
const TIPOS = [["", "Todos"], ["ls1", "1° informe"], ["ls2", "2° informe"], ["ls3", "3° informe"], ["do1", "1° del domingo (desactivado)"], ["do2", "2° del domingo (desactivado)"], ["viejo", "Formato anterior"]];
const ESTADOS = [["", "Todos"], ["publicado", "Publicado en los mapas"], ["sin-publicar", "Sin publicar"], ["enviado", "Enviado por correo"], ["placa", "Con placa para redes"]];
const cumpleTipo = (r, tipo) => !tipo || (tipo === "viejo" ? !(r.boton && botonDe(r.boton)) : r.boton === tipo);
const cumpleEstado = (r, e) => !e || (e === "publicado" ? !!r.publicadoEn : e === "sin-publicar" ? !r.publicadoEn : e === "enviado" ? r.envios > 0 : !!r.placa);

function Insignias({ r }) {
  return <span className="pron-insignias">
    {r.publicadoEn ? <span className="pron-insignia pron-insignia--mapas" title={`Publicado el ${fechaHora(r.publicadoEn)}${r.publicadoPor ? ` por ${r.publicadoPor}` : ""}`}>Publicado</span> : <span className="pron-insignia pron-insignia--borrador">Sin publicar</span>}
    {r.envios > 0 && <span className="pron-insignia pron-insignia--enviado" title={r.ultimoEnvio ? `Último envío: ${fechaHora(r.ultimoEnvio)}` : undefined}>Enviado{r.envios > 1 ? ` ×${r.envios}` : ""}</span>}
    {r.placa && <span className="pron-insignia pron-insignia--placa" title={`Placa generada el ${fechaHora(r.placa)}`}>Placa</span>}
  </span>;
}

// --- el informe completo ---------------------------------------------------------------------------------------------------
const Dato = ({ t, children }) => children ? <><dt>{t}</dt><dd>{children}</dd></> : null;

function DatosDelInforme({ informe }) {
  const { borrador: b, meta = {} } = informe, v2 = b.version === 2, x = v2 && botonDe(b.boton), envios = meta.envios || [];
  return <>
    <dl className="hist-datos">
      <Dato t="Informe">{x ? `${x.nombre}${x.grupo === "Domingo" ? " · domingo" : ""}` : "Formato anterior"}</Dato>
      <Dato t="Día de trabajo">{fechaDia(b.fecha)}</Dato>
      <Dato t="Sale a las">{v2 && b.emision ? `${b.emision} h` : ""}</Dato>
      <Dato t="Vigencia">{v2 && b.vigencia ? textoVigencia(b) : ""}</Dato>
      <Dato t="Armado por">{informe.creadoPor ? `${informe.creadoPor} · ${fechaHora(informe.creadoEn)}` : fechaHora(informe.creadoEn)}</Dato>
      <Dato t="Última modificación">{fechaHora(informe.actualizadoEn)}</Dato>
      <Dato t="Publicado en los mapas">{meta.publicadoEn ? `${fechaHora(meta.publicadoEn)}${meta.publicadoPor ? ` · ${meta.publicadoPor}` : ""}` : "Todavía no se publicó"}</Dato>
      <Dato t="Placa para redes">{meta.placa ? `Generada el ${fechaHora(meta.placa.generadoEn)}${meta.placa.por ? ` · ${meta.placa.por}` : ""}` : "Sin placa"}</Dato>
    </dl>
    {envios.length > 0 && <section>
      <h3>Correos enviados</h3>
      <ul className="hist-envios">{envios.map((e, i) => <li key={i}>{fechaHora(e.en)} · {e.destinatarios} destinatario{e.destinatarios === 1 ? "" : "s"}{e.por ? ` · ${e.por}` : ""}{e.asunto ? ` · «${e.asunto}»` : ""}</li>)}</ul>
    </section>}
    {v2 && Array.isArray(b.dias) ? b.dias.map((d) => <section className="hist-dia-det" key={d.fecha}>
      <h3>{fechaDia(d.fecha)}</h3>
      {d.resumen && <p className="hist-resumen">{d.resumen}</p>}
      <div className="hist-tabla-ancha"><table className="tabla">
        <thead><tr><th>Zona</th>{d.temps.map((t) => <th key={t}>{CORTO_TEMP[t]}</th>)}</tr></thead>
        <tbody>{ZONAS_ORDEN.map((z) => <tr key={z}><th scope="row">{z}</th>{d.temps.map((t) => <td key={t}>{textoRango(d.zonas?.[z]?.[t]) || "—"}</td>)}</tr>)}</tbody>
      </table></div>
      <dl className="hist-datos">
        <Dato t="Humedad">{textoRango(d.humedad, "%")}</Dato>
        {d.presion && <Dato t="Presión">{textoRango(d.presionRango, "hPa")}</Dato>}
        <Dato t="Precipitaciones">{d.precipitaciones}</Dato>
        <Dato t="Vientos">{d.vientos}</Dato>
        <Dato t="Alertas">{d.alertas}</Dato>
      </dl>
      {d.ciudades?.length > 0 && <div className="hist-tabla-ancha"><table className="tabla">
        <thead><tr><th>Ciudad</th>{d.temps.map((t) => <th key={t}>{CORTO_TEMP[t]}</th>)}<th>Estado del tiempo</th><th>Alerta</th></tr></thead>
        <tbody>{d.ciudades.map((c) => <tr key={c.ciudad}><th scope="row">{c.ciudad}</th>{d.temps.map((t) => <td key={t}>{String(c[t] ?? "").trim() ? `${c[t]}°` : "—"}</td>)}<td>{c.condicion || "—"}</td><td>{c.alerta || "—"}</td></tr>)}</tbody>
      </table></div>}
    </section>) : <p className="admin-panel__hint">Este informe es del formato anterior: el contenido completo está en la pestaña «PDF».</p>}
  </>;
}

function VistaPdf({ id }) {
  const [url, setUrl] = useState(null), [error, setError] = useState("");
  useEffect(() => {
    let cancelado = false, creada = null;
    api.getPdfInformeHistorial(id).then((blob) => { if (cancelado) return; creada = URL.createObjectURL(blob); setUrl(creada); }).catch((e) => { if (!cancelado) setError(e.message); });
    return () => { cancelado = true; if (creada) URL.revokeObjectURL(creada); };
  }, [id]);
  if (error) return <p role="alert" className="admin-panel__error">{error}</p>;
  if (!url) return <p className="admin-panel__hint">Armando el PDF…</p>;
  return <div className="hist-pdf">
    <div className="hist-pdf__acciones">
      <a className="btn" href={url} target="_blank" rel="noopener noreferrer">Abrir en otra pestaña</a>
      <a className="btn" href={url} download={`PREVISION DEL TIEMPO #${id}.pdf`}>Descargar PDF</a>
    </div>
    <iframe title={`PDF del informe ${id}`} src={url} className="hist-pdf__visor" />
  </div>;
}

function DetalleInforme({ id }) {
  const [informe, setInforme] = useState(null), [error, setError] = useState(""), [pestana, setPestana] = useState("datos");
  useEffect(() => {
    let cancelado = false;
    setInforme(null); setError("");
    api.getInformeHistorial(id).then((i) => { if (cancelado) return; setInforme(i); setPestana(i.borrador?.version === 2 ? "datos" : "pdf"); }).catch((e) => { if (!cancelado) setError(e.message); });
    return () => { cancelado = true; };
  }, [id]);
  if (error) return <p role="alert" className="admin-panel__error">{error}</p>;
  if (!informe) return <p className="admin-panel__hint">Cargando el informe…</p>;
  return <>
    <div className="hist-pestanas" role="tablist" aria-label="Qué ver del informe">
      {[["datos", "Datos"], ["pdf", "PDF"]].map(([k, n]) => <button key={k} type="button" role="tab" aria-selected={pestana === k} className="btn" onClick={() => setPestana(k)}>{n}</button>)}
    </div>
    {pestana === "datos" ? <DatosDelInforme informe={informe} /> : <VistaPdf id={id} />}
  </>;
}

// --- la pantalla ----------------------------------------------------------------------------------------------------------------
export default function HistorialInformesPage() {
  const [hasta, setHasta] = useState(hoyART), [desde, setDesde] = useState(() => sumarDias(hoyART(), -30));
  const [filas, setFilas] = useState(null), [error, setError] = useState(""), [cargando, setCargando] = useState(false);
  const [tipo, setTipo] = useState(""), [estado, setEstado] = useState(""), [quien, setQuien] = useState("");
  const [abierto, setAbierto] = useState(null);

  const cargar = useCallback(async () => {
    if (!desde || !hasta) return;
    if (desde > hasta) { setError("La fecha «desde» es posterior a «hasta»."); return; }
    setCargando(true); setError("");
    try { setFilas((await api.getHistorialInformes({ desde, hasta })).informes); } catch (e) { setError(e.message); notificar("error", e.message); } finally { setCargando(false); }
  }, [desde, hasta]);
  useEffect(() => { cargar(); }, [cargar]);

  const autores = useMemo(() => [...new Set((filas || []).map((r) => r.creadoPor).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es")), [filas]);
  const visibles = useMemo(() => (filas || []).filter((r) => cumpleTipo(r, tipo) && cumpleEstado(r, estado) && (!quien || r.creadoPor === quien)), [filas, tipo, estado, quien]);
  const dias = useMemo(() => {
    const m = new Map();
    for (const r of visibles) { if (!m.has(r.fecha)) m.set(r.fecha, []); m.get(r.fecha).push(r); }
    return [...m]; // ya vienen de la fecha más nueva a la más vieja
  }, [visibles]);
  const rapido = (n) => { setHasta(hoyART()); setDesde(sumarDias(hoyART(), -(n - 1))); };
  const limpiar = () => { setTipo(""); setEstado(""); setQuien(""); };
  const filtrado = tipo || estado || quien;

  return (
    <div className="panel-layout">
      <BrandHeader subtitulo="Historial de informes"><VolverConfiguracion /></BrandHeader>
      <main id="contenido-principal" tabIndex={-1} className="hist-pagina">
        <div className="panel-intro"><h1>Historial de informes</h1><p>Los informes meteorológicos que se hicieron, día por día. Hacé clic en uno para verlo completo.</p></div>

        <section className="hist-filtros" aria-label="Filtros">
          <CampoFecha label="Desde" value={desde} max={hasta} onChange={(v) => v && setDesde(v)} />
          <CampoFecha label="Hasta" value={hasta} min={desde} max={hoyART()} onChange={(v) => v && setHasta(v)} />
          <label className="field"><span>Informe</span><select value={tipo} onChange={(e) => setTipo(e.target.value)}>{TIPOS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
          <label className="field"><span>Estado</span><select value={estado} onChange={(e) => setEstado(e.target.value)}>{ESTADOS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
          <label className="field"><span>Armado por</span><select value={quien} onChange={(e) => setQuien(e.target.value)}><option value="">Todos</option>{autores.map((a) => <option key={a} value={a}>{a}</option>)}</select></label>
          <div className="hist-filtros__rapidos">
            <button type="button" className="btn" onClick={() => rapido(7)}>Últimos 7 días</button>
            <button type="button" className="btn" onClick={() => rapido(31)}>Último mes</button>
            <button type="button" className="btn" onClick={() => rapido(92)}>Últimos 3 meses</button>
            {filtrado && <button type="button" className="btn btn--ghost" onClick={limpiar}>Quitar filtros</button>}
          </div>
        </section>

        {error && <p role="alert" className="admin-panel__error">{error}</p>}
        {!filas && !error && <p className="admin-panel__hint">Cargando…</p>}
        {filas && <p className="hist-conteo" role="status" aria-live="polite">{cargando ? "Actualizando…" : `${visibles.length} informe${visibles.length === 1 ? "" : "s"}${filtrado ? ` de ${filas.length}` : ""} en ${dias.length} día${dias.length === 1 ? "" : "s"}.`}</p>}
        {filas && !visibles.length && <p className="admin-panel__hint">{filas.length ? "Ningún informe cumple con los filtros." : "No hay informes en ese rango de fechas."}</p>}

        {dias.length > 0 && <div className="hist-tabla-ancha"><table className="tabla hist-tabla">
          <thead><tr><th>N°</th><th>Informe</th><th>Sale</th><th>Vigencia</th><th>Armado por</th><th>Última modificación</th><th>Estado</th></tr></thead>
          <tbody>
            {dias.map(([fecha, lista]) => <Fragment key={fecha}>
              <tr className="hist-dia"><th colSpan={7} scope="colgroup">{fechaDia(fecha)} · {lista.length} informe{lista.length === 1 ? "" : "s"}</th></tr>
              {lista.map((r) => <tr key={r.id} className="hist-fila" tabIndex={0} role="button" aria-label={`Ver el informe ${r.id}, ${etiquetaInforme(r)}, ${fechaDia(r.fecha)}`} onClick={() => setAbierto(r)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setAbierto(r); } }}>
                <td>#{r.id}</td>
                <td><strong>{etiquetaInforme(r)}</strong></td>
                <td>{r.emision ? `${r.emision} h` : "—"}</td>
                <td className="hist-vigencia">{r.vigencia ? textoVigencia({ vigencia: r.vigencia }) : "—"}</td>
                <td>{r.creadoPor || "—"}</td>
                <td>{fechaHora(r.actualizadoEn)}</td>
                <td><Insignias r={r} /></td>
              </tr>)}
            </Fragment>)}
          </tbody>
        </table></div>}
      </main>

      <Modal abierto={!!abierto} alCerrar={() => setAbierto(null)} titulo={abierto ? `Informe #${abierto.id} · ${etiquetaInforme(abierto)} · ${fechaDia(abierto.fecha)}` : ""} ancho={1000}>
        {abierto && <DetalleInforme id={abierto.id} />}
      </Modal>
    </div>
  );
}
