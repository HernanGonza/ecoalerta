import PlacaPreview from "../components/PlacaPreview";
import { useNotificacion } from "../lib/useNotificacion";
import PublicationStatus from "../components/PublicationStatus";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import BrandHeader from "../components/BrandHeader";
import EmbedShare from "../components/EmbedShare";
import RiesgoMap from "../components/RiesgoMap";
import PublicarEnRedes from "../components/PublicarEnRedes";
import MenuAcciones from "../components/MenuAcciones";
import { publicarAlertasPorPasos } from "../lib/asistentesAlertas";
import { editarMapaExtremas, ASISTENTE_DE, TIPOS, epigrafeExtremas } from "../lib/asistentesExtremas";
import { cambiarVigenciaPorPasos, recomendacionesPorPasos, avisoDeAlertaPorPasos, actualizacionNivelPorPasos, nivelDe, nivelDelMapa, proximoCambioDeNivel, TIPO_PLACA } from "../lib/asistentePlacasAlerta";
import { vigenciasPorNivelPorPasos } from "../lib/asistenteVigencias";
import { confirmar, pedirTexto, pedirCampos } from "../lib/ui";
import { enFemenino } from "../lib/nivelAlerta.js";
import * as api from "../apiTemperaturasExtremas";

/**
 * «Alertas por temperaturas extremas» (calor o frío): el mismo panel que «Alertas meteorologicas» (tarjetas de la pila,
 * fila y programadas, vigencias por nivel, fijar, leyendas, placas para redes), contra sus propias rutas y tablas. Una alerta
 * es de un solo tipo; su ícono (sol o copo de nieve) sale del tipo. Se carga a mano (no hay SMN de base).
 */
const AR = "America/Argentina/Buenos_Aires";
const fechaHora = (iso) => new Date(iso).toLocaleString("es-AR", { timeZone: AR, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const horaCorta = (d) => d.toLocaleString("es-AR", { timeZone: AR, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const NIVELES = ["Rojo", "Naranja", "Amarillo"];

const zonasDe = (catalogo, pub) => catalogo.departamentos.map((d) => { const z = (pub?.zonasBase || pub?.zonas)?.find((x) => String(x.id) === String(d.id)); return { id: String(d.id), categoria: z?.categoria === "Gris" ? "Verde" : z?.categoria || "Verde" }; });
const enBlanco = (catalogo) => catalogo.departamentos.map((d) => ({ id: String(d.id), categoria: "Verde" }));
/** El ícono del tipo, con el color del nivel más alto del mapa y, si hay otro nivel, ese de segundo color (igual que el servidor). */
function iconosDe(tipo, zonas) {
  const presentes = NIVELES.filter((n) => zonas.some((z) => z.categoria === n));
  return tipo && presentes.length ? [{ id: tipo, categoria: presentes[0], ...(presentes[1] ? { categoria2: presentes[1] } : {}) }] : [];
}
const comoImagenes = (p) => ({ feed: p.feedUrl, historias: p.historiasUrl, feedNombre: p.feedNombre, historiasNombre: p.historiasNombre });
/** Las publicaciones traen sus datos; los asistentes compartidos hablan con `pub._api`. */
const conApi = (v) => v && { ...v, _api: api.apiDe(v.tipo) };

export default function TemperaturasExtremasPage() {
  const [catalogo, setCatalogo] = useState(null), [geo, setGeo] = useState(null), [zonas, setZonas] = useState([]), [tipo, setTipo] = useState(null), [publicado, setPublicado] = useState(null);
  const [error, setError] = useState(""), [mensaje, setMensaje] = useState("");
  useNotificacion(mensaje);
  const [pendientes, setPendientes] = useState(null), [despublicando, setDespublicando] = useState(null);
  const vigentes = pendientes?.vigentes, enFila = pendientes?.enFila || [];
  const cargarVigentes = () => api.getPendientes().then((p) => { setPendientes(p); return p; }).catch((e) => { setPendientes({ vigentes: [], enFila: [] }); setError(e.message); });
  const [nueva, setNueva] = useState(false), [seleccionada, setSeleccionada] = useState(null), [fijando, setFijando] = useState(false);
  const [imagenes, setImagenes] = useState(null), [vista, setVista] = useState("mapa"), [eliminando, setEliminando] = useState(null);
  useEffect(() => { cargarVigentes(); const t = setInterval(cargarVigentes, 60000); return () => clearInterval(t); }, []);
  useEffect(() => {
    let vivo = true;
    Promise.all([api.getCatalogo(), api.getGeojson(), api.getActual()]).then(([c, g, p]) => {
      if (!vivo) return;
      setCatalogo(c); setGeo(g); setPublicado(p?.id ? p : null); setZonas(zonasDe(c, p?.id ? p : null)); setTipo(p?.id ? p.tipo : null); setSeleccionada(p?.id ?? null);
    }).catch((e) => { if (vivo) setError(e.message); });
    return () => { vivo = false; };
  }, []);

  const antes = (id) => (publicado?.zonasBase || publicado?.zonas)?.find((p) => String(p.id) === String(id))?.categoria || "Verde";
  const zonasCambiadas = zonas.filter((z) => z.categoria !== antes(z.id));
  const cambios = zonasCambiadas.length > 0 || (nueva && !!tipo && zonas.some((z) => z.categoria !== "Verde"));
  const republicar = !!publicado && !cambios;
  const detalle = zonasCambiadas.map((z) => ({ nombre: catalogo?.departamentos.find((d) => String(d.id) === String(z.id))?.nombre || String(z.id), antes: antes(z.id), despues: z.categoria }));
  const todoVerde = zonas.length > 0 && zonas.every((z) => !z.categoria || z.categoria === "Verde");
  // Para el mapa de la página y su leyenda: catálogo con el ícono de cada tipo.
  const catalogoMapa = catalogo && { ...catalogo, iconos: catalogo.tipos.map((t) => ({ id: t.id, nombre: t.nombre })) };

  // El mapa de la página sigue a lo publicado (como en alertas meteorológicas): si no hay borrador, pasa a la siguiente vigente o se apaga.
  const hayAlgunaVigente = !!pendientes && (vigentes?.length > 0 || enFila.length > 0);
  const sinNadaPublicado = !!pendientes && !!catalogo && !publicado && !nueva && !cambios;
  const mostrarPublicada = (v) => { setZonas(zonasDe(catalogo, v)); setTipo(v.tipo); setPublicado(v); setSeleccionada(v.id); setImagenes(null); };
  useEffect(() => {
    if (!pendientes || !catalogo || nueva || cambios) return;
    if (publicado && [...(vigentes || []), ...enFila].some((x) => x.id === publicado.id)) return;
    if (vigentes?.[0]) { mostrarPublicada(vigentes[0]); return; }
    if (!publicado) return;
    setZonas(enBlanco(catalogo)); setTipo(null); setPublicado(null); setSeleccionada(null); setImagenes(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendientes, catalogo, publicado, nueva, cambios]);
  useEffect(() => {
    if (!pendientes || !catalogo || nueva || cambios || !publicado) return;
    const fresco = [...(vigentes || []), ...enFila].find((x) => x.id === publicado.id);
    if (fresco && JSON.stringify(zonasDe(catalogo, fresco)) !== JSON.stringify(zonasDe(catalogo, publicado))) mostrarPublicada(fresco);
    else if (fresco) setPublicado(fresco);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendientes]);

  const aplicarBorrador = (z, t) => { setZonas(z); if (t) setTipo(t); };
  // «Nueva alerta»: elegir calor o frío, armar el mapa (borrador que aparece arriba de la pila).
  async function nuevaAlerta() {
    if (cambios && !(await confirmar({ titulo: "¿Empezar una alerta nueva?", texto: "Se descartan los cambios del borrador que no publicaste.", confirmar: "Empezar de cero" }))) return;
    const blanco = enBlanco(catalogo);
    setZonas(blanco); setTipo(null); setPublicado(null); setNueva(true); setImagenes(null); setVista("mapa"); setSeleccionada(null);
    editarMapaExtremas({ catalogo, zonas: blanco, tipo: "calor", elegirTipo: true, aplicar: aplicarBorrador });
  }
  const editarBorrador = () => editarMapaExtremas({ catalogo, zonas, tipo, elegirTipo: nueva, aplicar: aplicarBorrador });
  // «Editar mapa» de una tarjeta: se corrige en el lugar (queda guardado en esa alerta y en el mapa público, sin republicar).
  async function editarMapaDe(v) {
    if (v.id !== seleccionada && !(await verEnMapa(v))) return;
    editarMapaExtremas({ catalogo, zonas: v.id === seleccionada ? zonas : zonasDe(catalogo, v), aplicar: aplicarBorrador, guardar: async (z) => {
      await api.cambiarMapaAlerta(v.id, z);
      const p = await cargarVigentes();
      const nuevaPub = p && [...p.vigentes, ...p.enFila].find((x) => x.id === v.id);
      if (nuevaPub) { mostrarPublicada(nuevaPub); setNueva(false); }
    } });
  }
  function descartar() {
    const volver = nueva ? (vigentes || [])[0] || enFila[0] || null : publicado;
    setNueva(false); setImagenes(null); setVista("mapa");
    setZonas(volver ? zonasDe(catalogo, volver) : enBlanco(catalogo)); setTipo(volver?.tipo ?? null); setPublicado(volver); setSeleccionada(volver?.id ?? null);
  }
  const ultimaMapa = [...(vigentes || []), ...enFila].find((v) => v.id === seleccionada)?.placas?.find((p) => p.tipo === "mapa");
  const imagenesPlaca = imagenes || (ultimaMapa ? comoImagenes(ultimaMapa) : null);
  const crearPlacaParaRedes = (v) => ASISTENTE_DE.mapa({ pub: conApi(v), catalogo, alTerminar: (placa) => { setImagenes(comoImagenes(placa)); setVista("placa"); cargarVigentes(); } });

  // Publica un mapa: el del borrador o el de una alerta ya emitida (republicar).
  const abrirPublicacion = ({ zonas: z, tipo: t, ...resto }) => publicarAlertasPorPasos({
    catalogo, zonas: z, vigentes: vigentes || [], enFila,
    publicar: async (opciones) => {
      const pub = await api.publicar(t, z, opciones);
      setPublicado(pub); setNueva(false); setSeleccionada(pub.id); setZonas(zonasDe(catalogo, pub)); setTipo(pub.tipo); await cargarVigentes();
      setMensaje(pub.enFilaDe ? "Quedó en fila: aparece sola cuando termine la anterior." : pub.publicarDesde ? `Quedó programada: aparece sola en el mapa público el ${fechaHora(pub.publicarDesde)} (12 horas antes de entrar en vigencia).` : "Publicado. El mapa público ya muestra este mapa.");
      return pub;
    }, ...resto });
  const revisarYPublicar = () => abrirPublicacion({ zonas, tipo, cambios: detalle, sinPublicar: !publicado, iconosCambiaron: false, republicar, nueva,
    corrige: nueva ? null : publicado?.id ?? null, periodoSugerido: publicado?.periodo || "Próximas 24 horas" });
  async function republicarDe(v) {
    if (!(await verEnMapa(v))) return;
    abrirPublicacion({ zonas: zonasDe(catalogo, v), tipo: v.tipo, cambios: [], sinPublicar: false, iconosCambiaron: false, republicar: true, nueva: false, corrige: v.id, periodoSugerido: v.periodo || "Próximas 24 horas" });
  }
  const periodoDe = (id) => [...(vigentes || []), ...enFila].find((x) => x.id === id)?.periodo || "la anterior";
  async function despublicar(v) {
    const esperando = enFila.includes(v), siguiente = enFila.find((x) => x.enFilaDe === v.id);
    const ok = await confirmar(esperando
      ? { titulo: "¿Sacar la alerta de la fila?", texto: "No va a aparecer en el mapa público.", confirmar: "Sacar de la fila" }
      : { titulo: "¿Sacar la alerta del mapa público?", texto: `Deja de mostrarse ahora, sin esperar a que venza.${siguiente ? ` En su lugar aparece «${siguiente.periodo}».` : ""}`, confirmar: "Despublicar" });
    if (!ok) return;
    setDespublicando(v.id); setError("");
    try { await api.despublicarAlerta(v.id); await cargarVigentes(); setMensaje(esperando ? "Listo: la alerta salió de la fila." : siguiente ? `Listo: ahora se muestra «${siguiente.periodo}».` : "Listo: la alerta ya no se muestra en el mapa público."); }
    catch (e) { setError(e.message); }
    finally { setDespublicando(null); }
  }
  async function borrar(v) {
    const ok = await confirmar({ titulo: `¿Borrar la alerta «${v.periodo}»?`, confirmar: "Borrar para siempre",
      texto: `Se borra la alerta con sus placas y su historial, y no se puede deshacer. ${v.placas?.some((p) => p.redes?.length) ? "Alguna placa ya se publicó en redes: allá no se borra. " : ""}Si sólo querés sacarla del mapa público, usá «Despublicar».` });
    if (!ok) return;
    setDespublicando(v.id); setError("");
    try { await api.borrarAlerta(v.id); await cargarVigentes(); setMensaje("Listo: la alerta se borró."); }
    catch (e) { setError(e.message); }
    finally { setDespublicando(null); }
  }
  async function verEnMapa(v) {
    if (v.id === seleccionada) return true;
    if (cambios && !(await confirmar({ titulo: "¿Ver otra alerta?", texto: "Se descartan los cambios del borrador que no publicaste.", confirmar: "Ver la otra" }))) return false;
    mostrarPublicada(v); setNueva(false); setVista("mapa");
    return true;
  }
  const alTocarTarjeta = (v) => (e) => { if (e.target.closest("button, a, input, label")) return; verEnMapa(v); };
  const alTeclaTarjeta = (v) => (e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); verEnMapa(v); } };
  const fijada = [...(vigentes || []), ...enFila].find((x) => x.fijada);
  async function fijar(v) {
    setFijando(true); setError("");
    try { await api.fijarAlerta(v ? v.id : null); await cargarVigentes(); setMensaje(v ? `Listo: el mapa público muestra sólo «${v.periodo}».` : "Listo: el mapa público vuelve a mostrar las alertas según su vigencia."); }
    catch (e) { setError(e.message); }
    finally { setFijando(false); }
  }
  async function cambiarLeyenda(v) {
    const nuevaLeyenda = await pedirTexto({ titulo: "Leyenda en el mapa público", texto: "Es el texto que se lee en el mapa público. No cambia ninguna placa.", valor: v.periodo || "" });
    if (!nuevaLeyenda || nuevaLeyenda === (v.periodo || "")) return;
    setError("");
    try { await api.cambiarLeyendaAlerta(v.id, nuevaLeyenda); await cargarVigentes(); setMensaje(`Listo: el mapa público ahora dice «${nuevaLeyenda}».`); }
    catch (e) { setError(e.message); }
  }
  async function cambiarLeyendasPorColor(v) {
    const niveles = NIVELES.filter((n) => (v.zonasBase || v.zonas || []).some((z) => z.categoria === n));
    if (!niveles.length) { setError("Esta alerta no tiene departamentos en amarillo, naranja ni rojo."); return; }
    const nuevas = await pedirCampos({ titulo: "Leyendas de los departamentos", texto: "Es lo que se lee al tocar un departamento en el mapa público, según su color. Vacío = vuelve a la descripción del SMN de ese nivel.",
      campos: niveles.map((n) => ({ clave: n, etiqueta: `Alerta ${enFemenino(n).toLowerCase()}`, valor: v.leyendas?.[n] || "" })) });
    if (!nuevas) return;
    setError("");
    try { await api.cambiarLeyendasAlerta(v.id, nuevas); await cargarVigentes(); setMensaje("Listo: el mapa público muestra las leyendas nuevas al tocar los departamentos."); }
    catch (e) { setError(e.message); }
  }
  const propsTarjeta = (v) => ({ className: `alerta-tarjeta${v.id === seleccionada ? " alerta-tarjeta--elegida" : ""}`, onClick: alTocarTarjeta(v), onKeyDown: alTeclaTarjeta(v), tabIndex: 0, "aria-current": v.id === seleccionada || undefined, title: "Tocá la tarjeta para ver esta alerta en el mapa" });
  const estadoPublico = fijada
    ? <p className="alerta-mapa-publico alerta-mapa-publico--fijada">📌 El mapa público muestra sólo «{fijada.periodo}» (fijada a mano).</p>
    : vigentes?.length > 1 ? <p className="alerta-mapa-publico">El mapa público muestra las {vigentes.length} vigentes, con páginas para pasar de una a otra.</p>
    : vigentes?.length === 1 ? <p className="alerta-mapa-publico">El mapa público muestra «{vigentes[0].periodo}» según su vigencia.</p> : null;

  const colorNivel = (n) => catalogo?.categorias.find((c) => c.nombre === n)?.color;
  const asistentePlaca = (fn, v) => fn({ pub: conApi(v), catalogo, alTerminar: cargarVigentes });
  const accionesPlacas = (v) => <>
    <MenuAcciones primario etiqueta="Editar" items={[
      { texto: "Niveles del mapa", alHacer: () => editarMapaDe(v) },
      { texto: "Horarios por nivel", alHacer: () => vigenciasPorNivelPorPasos({ pub: conApi(v), catalogo, alTerminar: cargarVigentes }) },
      { texto: "Leyenda del título", alHacer: () => cambiarLeyenda(v) },
      { texto: "Leyendas por color", alHacer: () => cambiarLeyendasPorColor(v) },
    ]} />
    <MenuAcciones etiqueta="Placas para redes" items={[
      { texto: "Placa del mapa", alHacer: () => crearPlacaParaRedes(v) },
      { texto: "Actualización de vigencia", alHacer: () => asistentePlaca(cambiarVigenciaPorPasos, v) },
      { texto: "Recomendaciones", alHacer: () => asistentePlaca(recomendacionesPorPasos, v) },
      { texto: "Aviso de alerta", alHacer: () => asistentePlaca(avisoDeAlertaPorPasos, v) },
      { texto: "Actualización de nivel", alHacer: () => asistentePlaca(actualizacionNivelPorPasos, v) },
    ]} />
    <MenuAcciones etiqueta="Más" titulo="Más acciones" items={[
      { texto: "Republicar con otro período y vigencia", alHacer: () => republicarDe(v) },
      { texto: v.fijada ? "Desfijar (volver a automático)" : "Fijar en el mapa público", deshabilitado: fijando, alHacer: () => fijar(v.fijada ? null : v) },
      { separador: true },
      { texto: enFila.includes(v) ? "Sacar de la fila" : "Despublicar", peligro: true, deshabilitado: despublicando != null, alHacer: () => despublicar(v) },
      { texto: "Borrar alerta", peligro: true, deshabilitado: despublicando != null, alHacer: () => borrar(v) },
    ]} />
  </>;
  const resumenHorarios = (v) => NIVELES.map((n) => {
    const dep = (v.zonasBase || v.zonas || []).find((z) => z.categoria === n);
    if (!dep) return null;
    const t = v.tramos?.[String(dep.id)];
    return { nivel: n, texto: t?.length ? t.map((x) => `${x.categoria} hasta ${fechaHora(x.hasta)}`).join(" → ") : `${n} hasta ${fechaHora(v.vigenteHasta)}` };
  }).filter(Boolean);
  const etiquetaNivel = (v) => {
    const n = nivelDe(v), prox = proximoCambioDeNivel(v);
    const niveles = NIVELES.filter((x) => (v.zonasBase || v.zonas || []).some((z) => z.categoria === x));
    const varios = niveles.length > 1 && n === nivelDelMapa(v);
    const fondo = varios ? `linear-gradient(90deg, ${niveles.map((x, i) => `${colorNivel(x)} ${(i / niveles.length) * 100}% ${((i + 1) / niveles.length) * 100}%`).join(", ")})` : undefined;
    return <><span className="alerta-nivel" style={{ "--nivel": colorNivel(n), ...(fondo ? { background: fondo } : {}) }}>{varios ? niveles.join(" / ") : n}</span>
      {prox && <span className="alerta-nivel alerta-nivel--proximo" style={{ "--nivel": colorNivel(prox.nivel) }} title="Según la «Actualización de nivel»">→ {prox.nivel} desde {horaCorta(prox.inicio)}</span>}</>;
  };
  const REDES = { facebook: "Facebook", instagram: "Instagram", telegram: "Telegram" };
  const dondeSalio = (redes) => [...new Set(redes.map((r) => REDES[r.destino] || r.destino))].join(", ");
  async function eliminarPlaca(pl) {
    const enRedes = pl.redes?.length > 0;
    const ok = await confirmar({ titulo: `¿Eliminar la placa «${TIPO_PLACA[pl.tipo]}»?`, confirmar: "Eliminar", texto: enRedes ? `Ya se publicó en redes (${dondeSalio(pl.redes)}): se saca sólo de acá, no de las redes.` : "Se saca de la tarjeta de la alerta." });
    if (!ok) return;
    setEliminando(pl.id); setError("");
    try { await conApi({ tipo: "calor" })._api.eliminarPlacaAlerta(pl.id); await cargarVigentes(); setMensaje("Listo: la placa se sacó de la tarjeta."); }
    catch (e) { setError(e.message); }
    finally { setEliminando(null); }
  }
  const nombresEnAlerta = (v) => (v.zonasBase || v.zonas || []).filter((z) => z.categoria && z.categoria !== "Verde").map((z) => catalogo?.departamentos?.find((d) => String(d.id) === String(z.id))?.nombre).filter(Boolean);
  const placasDe = (v) => v.placas?.length > 0 && <ul className="alerta-placas">{v.placas.map((pl) => {
    const actual = (pl.redes || []).filter((r) => r.version === "actual"), anterior = (pl.redes || []).filter((r) => r.version === "anterior");
    return <li key={pl.id} style={{ "--nivel": colorNivel(pl.nivel) }}>
      <a href={pl.feedUrl} target="_blank" rel="noreferrer"><img src={pl.feedUrl} alt={`Placa ${TIPO_PLACA[pl.tipo]}`} loading="lazy" /></a>
      <div>
        <strong>{TIPO_PLACA[pl.tipo]} · {pl.nivel}</strong>
        <small>{fechaHora(pl.editadoEn || pl.generadoEn)}{pl.editadoEn && " (editada)"}{pl.generadoPorEmail && <> · {pl.generadoPorEmail}</>} · <a href={`${pl.feedUrl}?download=${encodeURIComponent(pl.feedNombre)}`}>feed</a> · <a href={`${pl.historiasUrl}?download=${encodeURIComponent(pl.historiasNombre)}`}>historias</a></small>
        {actual.length > 0 && <span className="alerta-placas__redes">✓ Publicada en redes · {dondeSalio(actual)}</span>}
        {anterior.length > 0 && <span className="alerta-placas__redes alerta-placas__redes--anterior">La versión anterior se publicó en: {dondeSalio(anterior)}</span>}
        <div className="alerta-placas__acciones">
          <PublicarEnRedes unaVez alTerminar={cargarVigentes} className="btn btn--ghost" feedUrl={pl.feedUrl} historiasUrl={pl.historiasUrl} epigrafe={epigrafeExtremas({ alerta: v.tipo, tipo: TIPO_PLACA[pl.tipo], nivel: pl.nivel, periodo: v.periodo, departamentos: nombresEnAlerta(v) })} />
          <button type="button" className="btn btn--ghost" onClick={() => ASISTENTE_DE[pl.tipo]({ pub: conApi(v), catalogo, placa: pl, alTerminar: cargarVigentes })}>Editar</button>
          <button type="button" className="btn btn--ghost" disabled={eliminando != null} onClick={() => eliminarPlaca(pl)}>{eliminando === pl.id ? "Eliminando…" : "Eliminar"}</button>
        </div>
      </div>
    </li>;
  })}</ul>;
  const actualizadaEn = (v) => [v.actualizadaEn, ...(v.placas || []).filter((p) => p.tipo === "vigencia" || p.tipo === "nivel").map((p) => p.editadoEn || p.generadoEn)].filter(Boolean).sort().at(-1) || null;
  const tarjeta = (v, esperando) => <li key={v.id} id={`alerta-pub-${v.id}`} {...propsTarjeta(v)}>
    <div className="alerta-tarjeta__cab">
      <span className="alerta-nivel" style={{ "--nivel": "#2f6b8f", background: "#2f6b8f" }}>{TIPOS[v.tipo]?.emoji} {TIPOS[v.tipo]?.nombre}</span>
      {etiquetaNivel(v)}<strong>{v.periodo}{v.fijada && " 📌"}</strong><small className="alerta-numero">#{v.id}</small>
      <span className="alerta-tarjeta__estado">{esperando ? "En fila" : "Se ve ahora"}</span>
      {v.id === seleccionada && <span className="alerta-tarjeta__viendo">En el mapa de acá</span>}
    </div>
    <div className="alerta-tarjeta__resumen">{resumenHorarios(v).map((r) => <span key={r.nivel}><i style={{ background: colorNivel(r.nivel) }} />{r.texto}</span>)}</div>
    <small>{esperando ? v.publicarDesde && Date.parse(v.publicarDesde) > Date.now() ? <>Programada: aparece sola en el mapa el {fechaHora(v.publicarDesde)}</> : <>Aparece cuando termine «{periodoDe(v.enFilaDe)}»</> : <>Publicada el {fechaHora(v.publicadoEn)}</>}{actualizadaEn(v) && <> · actualizada el {fechaHora(actualizadaEn(v))}</>} · se saca sola el {fechaHora(v.vigenteHasta)}</small>
    <div className="avisos-lista__acciones">{accionesPlacas(v)}</div>
    {placasDe(v)}
  </li>;

  return <div className="admin-layout risk-layout meteo-layout">
    <BrandHeader subtitulo="Alertas por temperaturas extremas"><Link to="/panel/alertas-meteorologicas" className="btn-link">← Alertas meteorológicas</Link></BrandHeader>
    <section className="admin-panel" id="contenido-principal" tabIndex={-1}>
      <div className="editor-heading"><h1>Alertas por temperaturas extremas</h1><p>Calor o frío extremo. Cada tarjeta es una alerta publicada: se edita, se le sacan placas para redes y se despublica desde ahí.</p></div>
      {error && <div className="risk-message risk-message--error" role="alert">{error}</div>}
      {!catalogo ? <p>Cargando departamentos…</p> : <>
        <PublicationStatus changed={cambios} published={publicado}>{sinNadaPublicado && (hayAlgunaVigente ? "Elegí una tarjeta para verla en el mapa de acá." : "No hay ninguna alerta publicada: el mapa público está todo en verde.")}</PublicationStatus>
        <div className="admin-acciones">
          <button className="btn btn--primary btn--block" onClick={nuevaAlerta}>Nueva alerta</button>
        </div>
        {(nueva || cambios) && <div className="avisos-lista avisos-lista--pendiente">
          <h2>{nueva ? `Alerta nueva${tipo ? ` por ${TIPOS[tipo].nombre.toLowerCase()}` : ""} · sin publicar` : `Corrección de «${publicado?.periodo || "la alerta"}» · sin publicar`}</h2>
          <p className="avisos-lista__texto">{nueva && !cambios ? "Armá el mapa con «Editar mapa»." : "El mapa de la derecha muestra este borrador."}{!nueva && " Al publicarlo reemplaza a la alerta que estás corrigiendo."}</p>
          <div className="avisos-lista__acciones">
            <button type="button" className="btn btn--primary" disabled={todoVerde || !tipo || (nueva && !cambios)} onClick={revisarYPublicar}>Publicar en la página</button>
            <button type="button" className="btn" onClick={editarBorrador}>Editar mapa</button>
            <button type="button" className="btn btn--ghost" onClick={descartar}>Descartar</button>
          </div>
          {todoVerde && <p className="alerta-borrador__aviso">Está todo en verde, así que no es una alerta: poné al menos un departamento en amarillo, naranja o rojo con «Editar mapa».{!nueva && " Para sacar la alerta del mapa público, usá «Despublicar» en su tarjeta."}</p>}
        </div>}
        {vigentes?.length > 0 && <div className="avisos-lista">
          <h2>Vigentes en el mapa público</h2>
          {estadoPublico}
          <ul>{vigentes.map((v) => tarjeta(v, false))}</ul>
        </div>}
        {enFila.length > 0 && <div className="avisos-lista">
          <h2>En fila y programadas</h2>
          <ul>{enFila.map((v) => tarjeta(v, true))}</ul>
        </div>}
        {vigentes?.length === 0 && <p className="admin-panel__hint">No hay alertas por temperaturas extremas vigentes en el mapa público.</p>}
        <details><summary>Qué significa cada nivel</summary>{catalogo.categorias.map((c) => <p key={c.nombre}><strong>{c.nombre} · {c.accion}</strong><br />{c.descripcion}</p>)}</details>
        <EmbedShare path="/embed/alertas-temperaturas-extremas" title="Alertas por temperaturas extremas · Misiones" />
      </>}
    </section>
    <PlacaPreview vista={vista} onVista={setVista} titulo="alertas por temperaturas extremas" imagenes={imagenesPlaca}>
      {catalogo && geo ? <RiesgoMap geo={geo} zonas={zonas} iconos={iconosDe(tipo, zonas)} catalogo={catalogoMapa} titulo={tipo ? `Alerta por ${TIPOS[tipo].nombre.toLowerCase()}` : "Alertas por temperaturas extremas"} publicadoEn={cambios ? null : publicado?.publicadoEn} metaTitulo={sinNadaPublicado ? "Sin alertas publicadas" : undefined} /> : <div className="admin-map-area__vacio">Preparando mapa…</div>}
    </PlacaPreview>
  </div>;
}
