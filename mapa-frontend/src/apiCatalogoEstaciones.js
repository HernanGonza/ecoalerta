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

// Catálogo oficial de estaciones (SMN, INTA, SiNaRaMe, SNIH) con latitud y longitud, para la planilla de lluvias.
/** Busca por nombre: [{ nombre, lat, lng, fuente, red }]. */
export async function buscarEstacionesCatalogo(q) {
  return handleJson(await fetch(`${API_URL}/api/precipitaciones/catalogo?${new URLSearchParams({ q })}`, { cache: "no-store", ...CON_SESION }));
}
/** Completa la latitud y la longitud de las estaciones que no las tienen: { completadas, sinCoincidencia }. */
export async function completarCoordenadasEstaciones() {
  return handleJson(await fetch(`${API_URL}/api/precipitaciones/estaciones/completar-coordenadas`, { method: "POST", ...CON_SESION }));
}
