import { useEffect, useState } from "react";
import RiesgoMap from "../components/RiesgoMap";
import SelloDemo from "../components/SelloDemo";
import * as api from "../apiTemperaturasExtremas";

const AR = "America/Argentina/Buenos_Aires";
const fechaHora = (iso) => new Date(iso).toLocaleString("es-AR", { timeZone: AR, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const ORDEN = { Amarillo: 1, Naranja: 2, Rojo: 3 };
const FEMENINO = { Amarillo: "amarilla", Naranja: "naranja", Rojo: "roja" };
const nivelDe = (m) => (m.zonas || []).map((z) => z.categoria).reduce((a, b) => ((ORDEN[b] || 0) > (ORDEN[a] || 0) ? b : a), "Verde");
const esAlerta = (m) => (m.zonas || []).some((z) => z.categoria && !["Verde", "Gris"].includes(z.categoria));

// Página para el <iframe> del sitio del ministerio (sólo lectura): una tarjeta por cada alerta por temperaturas extremas
// vigente (calor o frío; pasada su vigencia desaparece sola). Si en el panel se fijó una, se ve sólo ésa.
export default function EmbedTemperaturasExtremasPage() {
  const [data, setData] = useState(null), [error, setError] = useState(""), [elegida, setElegida] = useState(null), [ahora, setAhora] = useState(Date.now());
  useEffect(() => {
    let cancelado = false, base;
    async function cargar() {
      try {
        if (!base) base = await Promise.all([api.getCatalogo(), api.getGeojson()]);
        const manuales = await api.getVigentes();
        if (!cancelado) { setData({ catalogo: { ...base[0], iconos: base[0].tipos.map((t) => ({ id: t.id, nombre: t.nombre })) }, geo: base[1], manuales }); setError(""); }
      } catch (e) { if (!cancelado) setError(e.message); }
    }
    cargar();
    const timer = setInterval(cargar, 60000), reloj = setInterval(() => setAhora(Date.now()), 15000);
    return () => { cancelado = true; clearInterval(timer); clearInterval(reloj); };
  }, []);

  if (!data) return <div className="base-map base-map--fallback"><div><strong>Alertas por temperaturas extremas · Misiones</strong><p>{error || "Cargando mapa…"}</p></div></div>;
  const vigentes = data.manuales.filter((m) => Date.parse(m.vigenteHasta) > ahora);
  const soloId = new URLSearchParams(window.location.search).get("id");
  const fijada = vigentes.find((m) => m.fijada);
  const tarjetas = (fijada ? [fijada] : vigentes).filter(esAlerta).map((m) => ({ clave: `manual-${m.id}`, manual: m })).filter((t) => !soloId || t.clave === soloId);
  if (!tarjetas.length) {
    const verde = fijada || vigentes.at(-1);
    return <div className="embed-risk"><SelloDemo />{error && <div className="embed-warning" role="status">No se pudo actualizar. Se muestra lo último recibido.</div>}
      <RiesgoMap embed geo={data.geo} zonas={verde?.zonas || data.catalogo.departamentos.map((d) => ({ id: String(d.id), categoria: "Verde" }))} iconos={[]} catalogo={data.catalogo} publicadoEn={verde?.publicadoEn} titulo="Alertas por temperaturas extremas" metaTitulo="Sin alertas publicadas" />
    </div>;
  }
  const actual = tarjetas.find((t) => t.clave === elegida) || tarjetas[0], indice = tarjetas.indexOf(actual);
  const ir = (paso) => setElegida(tarjetas[(indice + paso + tarjetas.length) % tarjetas.length].clave);
  const colorDe = (m) => data.catalogo.categorias.find((c) => c.nombre === nivelDe(m))?.color || "#2f8f5b";
  const nombreTipo = (m) => data.catalogo.tipos.find((t) => t.id === m.tipo)?.nombre || "Temperaturas extremas";

  return <div className="alertas-embed">
    <SelloDemo />
    {error && <div className="embed-warning" role="status">No se pudo actualizar. Se muestra lo último recibido.</div>}
    {tarjetas.length > 1 && <div className="alertas-embed__tarjetas" role="tablist" aria-label="Alertas vigentes">
      {tarjetas.map((t) => <button key={t.clave} type="button" role="tab" aria-selected={t === actual} className="alertas-embed__tarjeta" style={{ "--alerta-color": colorDe(t.manual) }} onClick={() => setElegida(t.clave)}>
        <strong>{t.manual.periodo}</strong>
        <span className="alertas-embed__nivel">{nombreTipo(t.manual)} · alerta {FEMENINO[nivelDe(t.manual)] || ""}</span>
        <small>Publicada el {fechaHora(t.manual.publicadoEn)}</small>
      </button>)}
    </div>}
    {tarjetas.length > 1 && <div className="alertas-embed__paginas" aria-label="Páginas">
      <button type="button" onClick={() => ir(-1)} aria-label="Alerta anterior">‹</button>
      <span>{indice + 1} de {tarjetas.length}</span>
      <button type="button" onClick={() => ir(1)} aria-label="Alerta siguiente">›</button>
    </div>}
    <div className="alertas-embed__mapa">
      <RiesgoMap key={actual.clave} embed geo={data.geo} zonas={actual.manual.zonas} iconos={actual.manual.iconos || []} leyendas={actual.manual.leyendas} catalogo={data.catalogo} publicadoEn={actual.manual.publicadoEn} titulo={`Alerta por ${nombreTipo(actual.manual).toLowerCase()}`} metaTitulo={actual.manual.periodo} />
    </div>
  </div>;
}
