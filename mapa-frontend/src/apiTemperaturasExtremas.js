import { API_URL } from "./config";

/**
 * API de las «Alertas por temperaturas extremas» (calor o frío): las mismas llamadas que las alertas meteorológicas
 * pero contra /api/alertas-temperaturas-extremas. Los asistentes de placas y vigencias (asistentePlacasAlerta.js,
 * asistenteVigencias.js) reciben este módulo como `pub._api` y usan los mismos nombres de función.
 */
const BASE = `${API_URL}/api/alertas-temperaturas-extremas`;
const CON_SESION = { credentials: "include" };
const JSON_POST = (body) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), ...CON_SESION });

async function handleJson(res) {
  if (!res.ok) {
    let msg = `Error ${res.status}`;
    try { const body = await res.json(); if (body?.error) msg = body.error; } catch { /* noop */ }
    throw new Error(msg);
  }
  return res.json();
}

// Catálogo y geometrías no cambian entre deploys: se comparte la promesa.
const cache = new Map();
function getEstatico(url) {
  if (!cache.has(url)) cache.set(url, (async () => handleJson(await fetch(url)))().catch((e) => { cache.delete(url); throw e; }));
  return cache.get(url);
}
export const getCatalogo = () => getEstatico(`${BASE}/catalogo`);
export const getGeojson = () => getEstatico(`${BASE}/geojson`);
export async function getActual() { const r = await fetch(`${BASE}/actual`, { cache: "no-store" }); return r.status === 404 ? null : handleJson(r); }

/** Publica el mapa de una alerta de `tipo` ("calor" | "frio"). */
export const publicar = (tipo, zonas, { periodo, vigenteHasta, reemplazar = [], enFilaDe = null, tramos = null, inicio = null }) =>
  fetch(`${BASE}/publicar`, JSON_POST({ tipo, zonas, periodo, vigenteHasta, reemplazar, enFilaDe, ...(tramos ? { tramos } : {}), ...(inicio ? { inicio } : {}) })).then(handleJson);
/** Panel: { vigentes, enFila }. */
export const getPendientes = async () => handleJson(await fetch(`${BASE}/pendientes`, { cache: "no-store", ...CON_SESION }));
/** Público (lo usa el iframe): las vigentes. */
export const getVigentes = async () => (await handleJson(await fetch(`${BASE}/vigentes`, { cache: "no-store" }))).publicaciones;
export const borrarAlerta = async (id) => handleJson(await fetch(`${BASE}/publicaciones/${id}`, { method: "DELETE", ...CON_SESION }));
export const despublicarAlerta = async (id) => handleJson(await fetch(`${BASE}/publicaciones/${id}/despublicar`, { method: "POST", ...CON_SESION }));
export const fijarAlerta = async (id) => handleJson(await fetch(`${BASE}/fijada`, JSON_POST({ id })));

// --- Con estos nombres los usan los asistentes compartidos (pub._api) ---
export const generarPlacaAlerta = async (publicacionId, payload) => handleJson(await fetch(`${BASE}/publicaciones/${publicacionId}/placas`, JSON_POST(payload)));
/** Con qué arrancar cada placa según el tipo de alerta: { ultimos, recomendaciones, iconos, limites }. */
const getUltimos = (tipo) => async () => handleJson(await fetch(`${BASE}/placas/ultimos?tipo=${encodeURIComponent(tipo)}`, { cache: "no-store", ...CON_SESION }));
export const eliminarPlacaAlerta = async (id) => handleJson(await fetch(`${BASE}/placas/${id}`, { method: "DELETE", ...CON_SESION }));
export const cambiarVigenciaAlerta = async (id, vigenteHasta) => handleJson(await fetch(`${BASE}/publicaciones/${id}/vigencia`, JSON_POST({ vigenteHasta })));
export const cambiarLeyendaAlerta = async (id, periodo) => handleJson(await fetch(`${BASE}/publicaciones/${id}/leyenda`, JSON_POST({ periodo })));
export const cambiarLeyendasAlerta = async (id, leyendas) => handleJson(await fetch(`${BASE}/publicaciones/${id}/leyendas`, JSON_POST({ leyendas })));
export const cambiarTramosAlerta = async (id, tramos) => handleJson(await fetch(`${BASE}/publicaciones/${id}/tramos`, JSON_POST({ tramos })));
export const cambiarMapaAlerta = async (id, zonas) => handleJson(await fetch(`${BASE}/publicaciones/${id}/mapa`, JSON_POST({ zonas })));

/** El módulo con los nombres que esperan los asistentes, para una alerta de `tipo` (se pone en `pub._api`). */
export function apiDe(tipo) {
  return { generarPlacaAlerta, getUltimosPlacasAlerta: getUltimos(tipo), eliminarPlacaAlerta, cambiarVigenciaAlerta, cambiarTramosAlerta, cambiarLeyendaAlerta, cambiarLeyendasAlerta, cambiarMapaAlerta };
}
