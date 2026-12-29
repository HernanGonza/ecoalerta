import { API_URL } from "./config";

const CON_SESION = { credentials: "include" };
async function handleJson(res) {
  if (!res.ok) {
    let msg = `Error ${res.status}`;
    try { const body = await res.json(); if (body?.error) msg = body.error; } catch { /* noop */ }
    throw new Error(msg);
  }
  return res.json();
}
const JSON_SESION = (metodo, cuerpo) => ({ method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo), ...CON_SESION });

// Bandeja de correo de la casilla institucional (módulo «bandeja-correo»).
export const getEstadoBandeja = async () => handleJson(await fetch(`${API_URL}/api/bandeja/estado`, { cache: "no-store", ...CON_SESION }));
export const getCarpetasBandeja = async () => handleJson(await fetch(`${API_URL}/api/bandeja/carpetas`, { cache: "no-store", ...CON_SESION }));
/** { mensajes, hayMas } de una carpeta; `q` busca, `noLeidos` filtra y `salto` pagina de a 30. */
export async function getMensajesBandeja({ carpeta = "inbox", q = "", noLeidos = false, salto = 0 } = {}) {
  const p = new URLSearchParams({ carpeta, ...(q ? { q } : {}), ...(noLeidos ? { noLeidos: "1" } : {}), salto: String(salto) });
  return handleJson(await fetch(`${API_URL}/api/bandeja/mensajes?${p}`, { cache: "no-store", ...CON_SESION }));
}
export const getMensajeBandeja = async (id) => handleJson(await fetch(`${API_URL}/api/bandeja/mensajes/${encodeURIComponent(id)}`, { cache: "no-store", ...CON_SESION }));
export const marcarLeidoBandeja = async (id, leido) => handleJson(await fetch(`${API_URL}/api/bandeja/mensajes/${encodeURIComponent(id)}`, JSON_SESION("PATCH", { leido })));
/** Baja un adjunto (con la sesión) y lo guarda con su nombre. */
export async function bajarAdjuntoBandeja(id, adjId, nombre) {
  const r = await fetch(`${API_URL}/api/bandeja/mensajes/${encodeURIComponent(id)}/adjuntos/${encodeURIComponent(adjId)}`, { cache: "no-store", ...CON_SESION });
  if (!r.ok) { let m = `Error ${r.status}`; try { m = (await r.json()).error || m; } catch { /* noop */ } throw new Error(m); }
  const url = URL.createObjectURL(await r.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: nombre });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const responderBandeja = async (id, { texto, todos }) => handleJson(await fetch(`${API_URL}/api/bandeja/mensajes/${encodeURIComponent(id)}/responder`, JSON_SESION("POST", { texto, todos })));
/** Correo nuevo: { para, cc, asunto, texto, archivos: File[] }. */
export async function enviarBandeja({ para, cc, asunto, texto, archivos = [] }) {
  const f = new FormData();
  f.append("para", para); f.append("cc", cc || ""); f.append("asunto", asunto); f.append("texto", texto);
  for (const a of archivos) f.append("archivos", a);
  return handleJson(await fetch(`${API_URL}/api/bandeja/enviar`, { method: "POST", body: f, ...CON_SESION }));
}
