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

// Historial de informes meteorológicos (módulo «historial-informes», sólo lectura).
/** Los informes de un rango de fechas de trabajo (AAAA-MM-DD, inclusive), livianos: { desde, hasta, informes }. */
export async function getHistorialInformes({ desde, hasta } = {}) {
  const q = new URLSearchParams({ ...(desde ? { desde } : {}), ...(hasta ? { hasta } : {}) });
  return handleJson(await fetch(`${API_URL}/api/informes-historial?${q}`, { cache: "no-store", ...CON_SESION }));
}
/** Un informe completo: { id, fecha, borrador, meta, creadoPor, creadoEn, actualizadoEn }. */
export async function getInformeHistorial(id) {
  return handleJson(await fetch(`${API_URL}/api/informes-historial/${id}`, { cache: "no-store", ...CON_SESION }));
}
/** El PDF del informe (Blob). */
export async function getPdfInformeHistorial(id) {
  const r = await fetch(`${API_URL}/api/informes-historial/${id}/pdf`, { cache: "no-store", ...CON_SESION });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "No se pudo armar el PDF.");
  return r.blob();
}
