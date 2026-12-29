import { useCallback, useEffect, useRef, useState } from "react";
import BrandHeader from "../components/BrandHeader";
import VolverConfiguracion from "../components/VolverConfiguracion";
import Modal from "../components/Modal";
import * as api from "../apiBandeja";
import { notificar } from "../lib/ui";
import "./precipitaciones.css"; // el estilo de <Modal>
import "./bandeja.css";

/**
 * Bandeja de correo de la casilla institucional (módulo «Bandeja de correo»): carpetas, lista de mensajes con búsqueda, lectura con adjuntos,
 * responder y redactar. Es UNA casilla (alertatemprana@) que ven todos los usuarios con el módulo.
 */
const AR = "America/Argentina/Buenos_Aires";
const MINUTO = 60_000;
const fechaCorta = (iso) => {
  if (!iso) return "";
  const d = new Date(iso), hoy = new Date();
  const mismoDia = d.toLocaleDateString("es-AR", { timeZone: AR }) === hoy.toLocaleDateString("es-AR", { timeZone: AR });
  return mismoDia ? d.toLocaleTimeString("es-AR", { timeZone: AR, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : d.toLocaleDateString("es-AR", { timeZone: AR, day: "2-digit", month: "2-digit", year: "2-digit" });
};
const fechaLarga = (iso) => (iso ? new Date(iso).toLocaleString("es-AR", { timeZone: AR, dateStyle: "full", timeStyle: "short" }) : "");
const tamano = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round((n || 0) / 1024))} KB`);
const quien = (p) => (p?.nombre ? `${p.nombre} <${p.email}>` : p?.email || "—");
const nombreCorto = (p) => p?.nombre || p?.email || "—";

/** Los mensajes HTML se muestran en un iframe aislado: sin scripts, sin formularios y, hasta que se pida, sin imágenes de internet. */
function CuerpoHtml({ html, imagenes }) {
  const doc = `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:${imagenes ? " https:" : ""}; style-src 'unsafe-inline'"><style>body{font:14px/1.5 system-ui,sans-serif;color:#1a1a1a;margin:12px;word-wrap:break-word}img{max-width:100%;height:auto}</style></head><body>${html}</body></html>`;
  return <iframe className="bdj-cuerpo" title="Contenido del mensaje" sandbox="allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={doc} />;
}

function Redactar({ modo, mensaje, alCerrar, alEnviado }) {
  const responder = modo !== "nuevo";
  const [para, setPara] = useState(""), [cc, setCc] = useState(""), [asunto, setAsunto] = useState(""), [texto, setTexto] = useState("");
  const [todos, setTodos] = useState(false), [archivos, setArchivos] = useState([]), [enviando, setEnviando] = useState(false), [error, setError] = useState("");
  async function enviar(e) {
    e.preventDefault(); setError(""); setEnviando(true);
    try {
      if (responder) await api.responderBandeja(mensaje.id, { texto, todos });
      else await api.enviarBandeja({ para, cc, asunto, texto, archivos });
      await notificar("success", responder ? "Respuesta enviada." : "Mensaje enviado.");
      alEnviado();
    } catch (err) { setError(err.message); } finally { setEnviando(false); }
  }
  const otros = mensaje ? [mensaje.de, ...mensaje.para, ...(mensaje.cc || [])].filter((p) => p.email) : [];
  return <form className="bdj-redactar" onSubmit={enviar}>
    {error && <div className="risk-message risk-message--error" role="alert">{error}</div>}
    {responder ? <>
      <p className="bdj-redactar__dest">Respuesta a <strong>{nombreCorto(mensaje.de)}</strong> · {mensaje.asunto}</p>
      {otros.length > 2 && <label className="bdj-check"><input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} /> Responder a todos ({otros.length} personas)</label>}
    </> : <>
      <label className="field">Para<input type="text" value={para} onChange={(e) => setPara(e.target.value)} placeholder="uno@dominio.gob.ar, otro@dominio.gob.ar" required autoFocus /></label>
      <label className="field">Cc (opcional)<input type="text" value={cc} onChange={(e) => setCc(e.target.value)} /></label>
      <label className="field">Asunto<input type="text" maxLength={250} value={asunto} onChange={(e) => setAsunto(e.target.value)} required /></label>
    </>}
    <label className="field">Mensaje<textarea rows={10} value={texto} onChange={(e) => setTexto(e.target.value)} required autoFocus={responder} /></label>
    {!responder && <label className="field">Adjuntos (hasta 5 archivos, 20 MB en total)<input type="file" multiple onChange={(e) => setArchivos([...e.target.files].slice(0, 5))} /></label>}
    <p className="admin-panel__hint">{responder ? "Sale desde la casilla institucional, citando el mensaje original." : "Sale desde la casilla institucional y queda en «Enviados»."}</p>
    <div className="bdj-redactar__acciones">
      <button type="button" className="btn" onClick={alCerrar} disabled={enviando}>Cancelar</button>
      <button type="submit" className="btn btn--primary" disabled={enviando}>{enviando ? "Enviando…" : "Enviar"}</button>
    </div>
  </form>;
}

export default function BandejaCorreoPage() {
  const [estado, setEstado] = useState(null), [error, setError] = useState("");
  const [carpetas, setCarpetas] = useState([]), [carpeta, setCarpeta] = useState("inbox");
  const [q, setQ] = useState(""), [busca, setBusca] = useState(""), [noLeidos, setNoLeidos] = useState(false);
  const [lista, setLista] = useState(null), [hayMas, setHayMas] = useState(false), [cargando, setCargando] = useState(false);
  const [selId, setSelId] = useState(null), [msg, setMsg] = useState(null), [cargandoMsg, setCargandoMsg] = useState(false), [imagenes, setImagenes] = useState(false);
  const [redactar, setRedactar] = useState(null); // "nuevo" | "responder"
  const pedido = useRef(0);

  useEffect(() => { api.getEstadoBandeja().then(setEstado).catch((e) => setError(e.message)); }, []);
  useEffect(() => { const t = setTimeout(() => setBusca(q.trim()), 400); return () => clearTimeout(t); }, [q]);

  const cargarCarpetas = useCallback(() => api.getCarpetasBandeja().then((r) => setCarpetas(r.carpetas)).catch((e) => setError(e.message)), []);
  /** Recarga la lista desde el principio (si `suave`, sin vaciarla ni mostrar «Cargando»). */
  const cargarLista = useCallback(async (suave = false) => {
    const mio = ++pedido.current;
    if (!suave) { setCargando(true); setLista(null); }
    try {
      const r = await api.getMensajesBandeja({ carpeta, q: busca, noLeidos });
      if (mio === pedido.current) { setLista(r.mensajes); setHayMas(r.hayMas); setError(""); }
    } catch (e) { if (mio === pedido.current) setError(e.message); } finally { if (mio === pedido.current) setCargando(false); }
  }, [carpeta, busca, noLeidos]);
  const masMensajes = async () => {
    setCargando(true);
    try { const r = await api.getMensajesBandeja({ carpeta, q: busca, noLeidos, salto: lista.length }); setLista((l) => [...l, ...r.mensajes.filter((m) => !l.some((x) => x.id === m.id))]); setHayMas(r.hayMas); } catch (e) { setError(e.message); } finally { setCargando(false); }
  };

  const disponible = estado?.disponible;
  useEffect(() => { if (disponible) cargarCarpetas(); }, [disponible, cargarCarpetas]);
  useEffect(() => { if (disponible) cargarLista(); }, [disponible, cargarLista]);
  // Cada minuto se mira si llegó algo (la pestaña oculta no consulta).
  useEffect(() => {
    if (!disponible) return undefined;
    const t = setInterval(() => { if (!document.hidden && !redactar) { cargarCarpetas(); cargarLista(true); } }, MINUTO);
    return () => clearInterval(t);
  }, [disponible, redactar, cargarCarpetas, cargarLista]);

  async function abrir(m) {
    setSelId(m.id); setMsg(null); setImagenes(false); setCargandoMsg(true);
    try {
      const d = await api.getMensajeBandeja(m.id);
      setMsg(d);
      if (!m.leido) { // se marca como leído al abrirlo
        setLista((l) => l?.map((x) => (x.id === m.id ? { ...x, leido: true } : x)));
        api.marcarLeidoBandeja(m.id, true).then(cargarCarpetas).catch(() => {});
      }
    } catch (e) { setError(e.message); setSelId(null); } finally { setCargandoMsg(false); }
  }
  async function marcar(leido) {
    try { await api.marcarLeidoBandeja(msg.id, leido); setLista((l) => l?.map((x) => (x.id === msg.id ? { ...x, leido } : x))); cargarCarpetas(); if (!leido) setSelId(null); } catch (e) { setError(e.message); }
  }
  const elegirCarpeta = (id) => { setCarpeta(id); setSelId(null); setMsg(null); setQ(""); };
  const sinPermiso = error.includes("permiso para leer");

  return <>
    <BrandHeader subtitulo="Bandeja de correo"><VolverConfiguracion /></BrandHeader>
    <main id="contenido-principal" tabIndex={-1} className="bdj-pagina">
      {estado && !estado.disponible && <div className="risk-message risk-message--error" role="alert">{error || "La bandeja necesita Microsoft 365 configurado en el servidor."}</div>}
      {estado?.simulada && <div className="risk-message" role="status">Casilla de muestra (modo desarrollo): estos mensajes no son reales.</div>}
      {error && estado?.disponible && <div className="risk-message risk-message--error" role="alert">{error}{sinPermiso && " Mientras tanto no se puede leer la bandeja."}</div>}
      {estado?.disponible && <div className={`bdj${selId ? " bdj--leyendo" : ""}`}>
        <nav className="bdj-carpetas" aria-label="Carpetas">
          <button type="button" className="btn btn--primary bdj-nuevo" onClick={() => setRedactar("nuevo")}>Redactar</button>
          <p className="bdj-casilla" title={estado.remitente}>{estado.remitente}</p>
          <ul>{carpetas.map((c) => <li key={c.id}><button type="button" className={`bdj-carpeta${c.id === carpeta ? " bdj-carpeta--activa" : ""}`} aria-current={c.id === carpeta ? "true" : undefined} onClick={() => elegirCarpeta(c.id)}>
            <span>{c.nombre}</span>{c.noLeidos > 0 && <b>{c.noLeidos}</b>}</button></li>)}</ul>
        </nav>

        <section className="bdj-lista" aria-label="Mensajes">
          <div className="bdj-busqueda">
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar en esta carpeta…" aria-label="Buscar mensajes" />
            <label className="bdj-check"><input type="checkbox" checked={noLeidos} onChange={(e) => setNoLeidos(e.target.checked)} /> Sin leer</label>
          </div>
          {lista === null ? <p className="admin-panel__hint" role="status">{cargando ? "Cargando…" : ""}</p> : !lista.length ? <p className="admin-panel__hint">No hay mensajes{busca || noLeidos ? " con ese filtro" : ""}.</p> :
            <ul className="bdj-mensajes">{lista.map((m) => <li key={m.id}><button type="button" className={`bdj-item${m.leido ? "" : " bdj-item--nuevo"}${m.id === selId ? " bdj-item--sel" : ""}`} onClick={() => abrir(m)}>
              <span className="bdj-item__de">{carpeta === "sentitems" || carpeta === "drafts" ? `Para: ${nombreCorto(m.para[0])}` : nombreCorto(m.de)}</span><span className="bdj-item__fecha">{fechaCorta(m.fecha)}</span>
              <span className="bdj-item__asunto">{m.conAdjuntos && <span aria-label="Con adjuntos" title="Con adjuntos">📎 </span>}{m.asunto}</span>
              <span className="bdj-item__vista">{m.vista}</span></button></li>)}</ul>}
          {hayMas && <button type="button" className="btn" onClick={masMensajes} disabled={cargando}>{cargando ? "Cargando…" : "Ver más"}</button>}
        </section>

        <article className="bdj-lectura" aria-label="Mensaje" aria-live="polite">
          {!selId ? <p className="admin-panel__hint bdj-vacio">Elegí un mensaje para leerlo.</p> : cargandoMsg || !msg ? <p className="admin-panel__hint" role="status">Abriendo el mensaje…</p> : <>
            <button type="button" className="btn bdj-volver" onClick={() => { setSelId(null); setMsg(null); }}>← Volver a la lista</button>
            <header className="bdj-cab">
              <h2>{msg.asunto}</h2>
              <dl className="bdj-meta">
                <dt>De</dt><dd>{quien(msg.de)}</dd>
                <dt>Para</dt><dd>{msg.para.map(quien).join(", ") || "—"}</dd>
                {msg.cc?.length > 0 && <><dt>Cc</dt><dd>{msg.cc.map(quien).join(", ")}</dd></>}
                <dt>Fecha</dt><dd>{fechaLarga(msg.fecha)}</dd>
              </dl>
              <div className="bdj-acciones">
                <button type="button" className="btn btn--primary" onClick={() => setRedactar("responder")}>Responder</button>
                <button type="button" className="btn" onClick={() => marcar(false)}>Marcar como no leído</button>
                {msg.cuerpo.tipo === "html" && !imagenes && <button type="button" className="btn" onClick={() => setImagenes(true)}>Mostrar imágenes</button>}
              </div>
            </header>
            {msg.adjuntos.filter((a) => !a.enLinea).length > 0 && <ul className="bdj-adjuntos" aria-label="Adjuntos">{msg.adjuntos.filter((a) => !a.enLinea).map((a) => <li key={a.id}><button type="button" className="bdj-adjunto" onClick={() => api.bajarAdjuntoBandeja(msg.id, a.id, a.nombre).catch((e) => setError(e.message))}>📎 {a.nombre}</button> <small>{tamano(a.tamano)}</small></li>)}</ul>}
            {msg.cuerpo.tipo === "html" ? <CuerpoHtml html={msg.cuerpo.contenido} imagenes={imagenes} /> : <pre className="bdj-texto">{msg.cuerpo.contenido}</pre>}
          </>}
        </article>
      </div>}
    </main>
    <Modal abierto={!!redactar} alCerrar={() => setRedactar(null)} titulo={redactar === "nuevo" ? "Mensaje nuevo" : "Responder"} ancho={680}>
      {redactar && <Redactar modo={redactar} mensaje={msg} alCerrar={() => setRedactar(null)} alEnviado={() => { setRedactar(null); if (carpeta === "sentitems") cargarLista(true); cargarCarpetas(); }} />}
    </Modal>
  </>;
}
