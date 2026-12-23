import { API_URL } from "./config";
import { enDemo, leerDemo, acpDePrueba, alertaDePrueba } from "./lib/demo";

// El back setea el cookie de sesión como httpOnly — hace falta pedirle al
// fetch que lo mande (y lo reciba) aunque front y back vivan en orígenes
// distintos (Vercel/Render en vez de estar detrás del mismo Caddy).
const CON_SESION = { credentials: "include" };
// Geometrías y catálogo cambian solo con un deploy. Compartir la promesa
// evita descargar los mismos MB cada vez que se cambia de pantalla.
const cacheEstatico = new Map();
async function getEstatico(url) {
  if (!cacheEstatico.has(url)) {
    const solicitud = (async () => handleJson(await fetch(url)))()
      .catch((error) => { cacheEstatico.delete(url); throw error; });
    cacheEstatico.set(url, solicitud);
  }
  return cacheEstatico.get(url);
}

async function handleJson(res) {
  if (!res.ok) {
    let msg = `Error ${res.status}`;
    try {
      const body = await res.json();
      if (body?.error) msg = body.error;
    } catch {
      /* noop */
    }
    throw new Error(msg);
  }
  return res.json();
}

/** { amanecer, anochecer } ("HH:MM", hora argentina) de un municipio en una fecha YYYY-MM-DD. Cacheado por municipio+fecha; falla si no hay dato. */
export function getSolDeMunicipio(municipioId, fecha) {
  return getEstatico(`${API_URL}/api/sol/${encodeURIComponent(municipioId)}${fecha ? `?fecha=${String(fecha).slice(0, 10)}` : ""}`);
}

/** { sale, sePone ("HH:MM" o null), fase, faseId, icono, iluminacion (%) } de la luna en un municipio y una fecha YYYY-MM-DD. Cacheado igual que el sol. */
export function getLunaDeMunicipio(municipioId, fecha) {
  return getEstatico(`${API_URL}/api/luna/${encodeURIComponent(municipioId)}${fecha ? `?fecha=${String(fecha).slice(0, 10)}` : ""}`);
}

// --- Envío del pronóstico por correo (Microsoft 365) ---
/** { configurado, remitente }: si el servidor tiene cargados los datos de Microsoft 365. */
export async function getCorreoEstado() {
  return handleJson(await fetch(`${API_URL}/api/correo/estado`, { cache: "no-store", ...CON_SESION }));
}
export async function getCorreoDestinatarios() {
  return (await handleJson(await fetch(`${API_URL}/api/correo/destinatarios`, { cache: "no-store", ...CON_SESION }))).destinatarios;
}
/** Reemplaza la lista completa de destinatarios: [{ nombre, email }]. */
export async function guardarCorreoDestinatarios(destinatarios) {
  return (await handleJson(await fetch(`${API_URL}/api/correo/destinatarios`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ destinatarios }), ...CON_SESION,
  }))).destinatarios;
}
/** Envía el pronóstico: el PDF adjunto, a los ids elegidos de la lista (en copia oculta). */
export async function enviarPronosticoPorCorreo({ pdf, asunto, cuerpo, ids }) {
  const form = new FormData();
  form.append("pdf", pdf);
  form.append("asunto", asunto);
  form.append("cuerpo", cuerpo);
  form.append("ids", JSON.stringify(ids));
  return handleJson(await fetch(`${API_URL}/api/correo/pronostico`, { method: "POST", body: form, ...CON_SESION }));
}
export async function getCorreoEnvios() {
  return (await handleJson(await fetch(`${API_URL}/api/correo/envios`, { cache: "no-store", ...CON_SESION }))).envios;
}

// --- Transmisión en vivo (YouTube, Facebook, otros; servicio `transmision`, sólo superadmin) ---
export async function getTransmisionEstado() {
  return handleJson(await fetch(`${API_URL}/api/transmision/estado`, { cache: "no-store", ...CON_SESION }));
}
/** destinos: ids de los destinos configurados en el servidor (["youtube", "facebook", …]). */
export async function iniciarTransmision(destinos) {
  return handleJson(await fetch(`${API_URL}/api/transmision/iniciar`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ destinos }), ...CON_SESION,
  }));
}
export async function detenerTransmision() {
  return handleJson(await fetch(`${API_URL}/api/transmision/detener`, { method: "POST", ...CON_SESION }));
}
/** URL de la vista previa (lo que se está transmitiendo); `t` evita la caché. */
export const urlCapturaTransmision = (t) => `${API_URL}/api/transmision/captura.jpg?t=${t}`;

// --- Pantalla de transmisión (/tv): qué se ve y en qué orden (Configuración → Pantalla TV) ---
/** { pantallas: [...] | null, actualizadoEn }. Público: lo lee /tv cada 20 s. */
export async function getRotacionTv() {
  return handleJson(await fetch(`${API_URL}/api/tv/rotacion`, { cache: "no-store" }));
}
/** Si los ACP / las alertas cortan la rotación de /tv: { acp?, alertas? } → { urgentes }. */
export async function guardarUrgentesTv(cambio) {
  return handleJson(await fetch(`${API_URL}/api/tv/urgentes`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cambio), ...CON_SESION,
  }));
}
export async function guardarRotacionTv(pantallas) {
  return handleJson(await fetch(`${API_URL}/api/tv/rotacion`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pantallas }), ...CON_SESION,
  }));
}
/** Sube un video o una imagen para /tv → { tipo, src }. `alAvanzar(0..1)`: los videos pesan, se muestra el avance. */
export function subirArchivoTv(archivo, alAvanzar) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_URL}/api/tv/archivos`);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) alAvanzar?.(e.loaded / e.total); };
    xhr.onload = () => {
      let cuerpo = {};
      try { cuerpo = JSON.parse(xhr.responseText); } catch { /* sin cuerpo */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(cuerpo);
      else reject(new Error(cuerpo.error || `Error ${xhr.status}`));
    };
    xhr.onerror = () => reject(new Error("Se cortó la conexión mientras se subía el archivo."));
    const form = new FormData();
    form.append("archivo", archivo);
    xhr.send(form);
  });
}
/** Los archivos subidos se guardan como "/api/tv/archivos/…": acá se les pone el servidor del backend. */
export const urlArchivoTv = (src) => (src?.startsWith("/api/") ? `${API_URL}${src}` : src);

export async function getMunicipios() {
  const res = await fetch(`${API_URL}/api/municipios`);
  return handleJson(res);
}

/**
 * Los 79 polígonos reales (GeoJSON, WGS84). Geometría pura, sin datos de
 * pronóstico — cambia poco, se puede cachear agresivo en el cliente.
 */
export async function getMunicipiosGeojson() {
  return getEstatico(`${API_URL}/api/municipios/geojson`);
}

/** Países del mundo (polígonos + fronteras). */
export async function getMundoGeojson() {
  return getEstatico(`${API_URL}/api/mundo/geojson`);
}

/** GeoJSON de división política / rótulos: `paises-labels`, `provincias`, `provincias-labels`. */
export async function getGeo(nombre) {
  return getEstatico(`${API_URL}/api/geo/${nombre}`);
}

/**
 * Endpoint principal del mapa interactivo: los 79 municipios con lat/lng
 * real + el pronóstico de la estación más cercana (de las 13 oficiales).
 */
export async function getMapaActual() {
  const res = await fetch(`${API_URL}/api/pronostico/mapa`);
  return handleJson(res);
}

/**
 * Vista previa (sin publicar) de los 79 municipios con los datos que el
 * operador está editando en ese momento.
 */
export async function getMapaPreview(filas, extendido = null) {
  const res = await fetch(`${API_URL}/api/pronostico/mapa-preview`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filas, extendido }),
    ...CON_SESION,
  });
  const data = await handleJson(res);
  return data.municipios;
}

/**
 * Último pronóstico publicado con su metadata: `{ publicadoEn, filas }`.
 * `null` si todavía no se publicó nada.
 */
/** Qué hay publicado ahora y desde dónde (sólo para el panel): { publicadoEn, fechaPronostico, origen, publicadoPor, localidades, conExtendido, conTextos } o null. */
export async function getPublicado() {
  return (await handleJson(await fetch(`${API_URL}/api/pronostico/publicado`, { cache: "no-store", ...CON_SESION }))).publicado;
}

export async function getActual() {
  const res = await fetch(`${API_URL}/api/pronostico/actual`);
  if (res.status === 404) return null;
  return handleJson(res);
}

/** `origen`: desde dónde se publica ("panel" = Previsión del tiempo, "ensamble" = el cajón del ensamble); queda en la tarjeta de lo publicado. */
export async function publicar(filas, fechaPronostico, extendido, origen = "panel") {
  const res = await fetch(`${API_URL}/api/pronostico/publicar`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filas, fechaPronostico, extendido: extendido || null, origen }),
    ...CON_SESION,
  });
  return handleJson(res);
}

/**
 * Pide al back que genere el PNG (server-side, con canvas) y devuelve un
 * Blob listo para descargar. Usa el último publicado si no se pasan filas.
 */
export async function generarPronosticoPlaca(filas, fechaPronostico, extra = {}) {
  return handleJson(await fetch(`${API_URL}/api/pronostico/placa`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...(filas ? { filas, fechaPronostico } : { fechaPronostico }), ...extra }), ...CON_SESION,
  }));
}
/** La última placa del pronóstico generada (o null). */
export async function getUltimaPlacaPronostico() {
  return (await handleJson(await fetch(`${API_URL}/api/pronostico/placas/ultima`, { cache: "no-store", ...CON_SESION }))).placa;
}
/** Las fotos de fondo de la placa del pronóstico (las de las placas diarias) y sus etiquetas. */
export async function getFondosPronostico() {
  return handleJson(await fetch(`${API_URL}/api/pronostico/fondos`, { cache: "no-store", ...CON_SESION }));
}
export const urlFondoRayos = `${API_URL}/api/avisos-especiales/fondo-rayos.jpg`;
export const urlFondoPronostico = (id) => `${API_URL}/api/pronostico/fondos/${id}.jpg`;
export async function renderPngEnBack(filas) {
  const res = await fetch(`${API_URL}/api/pronostico/render-png`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(filas ? { filas } : {}),
    ...CON_SESION,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Error ${res.status}`);
  }
  return res.blob();
}

export function iconUrl(condicion) {
  // Resuelto en el back (ignora tildes/mayúsculas) en vez de armar el
  // nombre de archivo a mano acá.
  return `${API_URL}/api/materiales/icono/${encodeURIComponent(condicion)}`;
}

// --- Sesión ---------------------------------------------------------------

export async function iniciarSesion(email, password) {
  const res = await fetch(`${API_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
    ...CON_SESION,
  });
  return handleJson(res);
}

export async function cerrarSesion() {
  const res = await fetch(`${API_URL}/api/auth/logout`, {
    method: "POST",
    ...CON_SESION,
  });
  return handleJson(res);
}

/** `null` si no hay sesión activa (en vez de tirar error — es el chequeo
 * normal al cargar la app). */
export async function getSesion() {
  const res = await fetch(`${API_URL}/api/auth/me`, CON_SESION);
  if (res.status === 401) return null;
  return handleJson(res);
}

// --- Usuarios (pantalla "Usuarios" del panel — sin alta pública) ----------

export async function listarUsuariosPanel() {
  return handleJson(await fetch(`${API_URL}/api/auth/usuarios`, CON_SESION));
}

export async function crearUsuarioPanel(datos) {
  const res = await fetch(`${API_URL}/api/auth/usuarios`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(datos),
    ...CON_SESION,
  });
  return handleJson(res);
}

export async function editarUsuarioPanel(id, datos) {
  const res = await fetch(`${API_URL}/api/auth/usuarios/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(datos),
    ...CON_SESION,
  });
  return handleJson(res);
}

// --- Alertas de incendio (NASA FIRMS, vía nuestro sistema de alertas) -----

/** Última tanda recibida por webhook (`null` si todavía no llegó ninguna). */
export async function getAlertasIncendioActual() {
  const res = await fetch(`${API_URL}/api/incendios/actual`, { cache: "no-store" });
  if (res.status === 404) return null;
  return handleJson(res);
}

export function escucharAlertasIncendio(onActualizar) {
  const eventos = new EventSource(`${API_URL}/api/incendios/eventos`);
  eventos.addEventListener("actualizado", onActualizar);
  return () => eventos.close();
}

// --- Riesgo por departamento (índice FWI de ECOSOTAT, calculado solo; la
// categoría PUBLICADA la sigue confirmando una persona) -------------------
export async function getRiesgoCatalogo() {
  return getEstatico(`${API_URL}/api/riesgo-incendios/catalogo`);
}
export async function getDepartamentosGeojson() {
  return getEstatico(`${API_URL}/api/departamentos/geojson`);
}
export async function getRiesgoActual() {
  const res = await fetch(`${API_URL}/api/riesgo-incendios/actual`, { cache: "no-store" });
  if (res.status === 404) return null;
  return handleJson(res);
}
/** Último cálculo automático del índice FWI (uno por departamento) — para
 * prellenar el editor en vez de arrancar en blanco. `null` si todavía no
 * corrió ninguna vez. */
export async function getRiesgoAutomatico() {
  const res = await fetch(`${API_URL}/api/riesgo-incendios/automatico`, { cache: "no-store", ...CON_SESION });
  if (res.status === 404) return null;
  return handleJson(res);
}
export async function publicarRiesgo(zonas) {
  return handleJson(await fetch(`${API_URL}/api/riesgo-incendios/publicar`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ zonas }), ...CON_SESION,
  }));
}

export async function generarRiesgoPlaca(zonas, fecha, extra = {}) {
  return handleJson(await fetch(`${API_URL}/api/riesgo-incendios/placa`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ zonas, fecha, ...extra }), ...CON_SESION,
  }));
}
export async function renderRiesgoPng(zonas, fecha) {
  const res = await fetch(`${API_URL}/api/riesgo-incendios/render-png`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ zonas, fecha }), ...CON_SESION,
  });
  if (!res.ok) { const body = await res.json().catch(() => ({})); throw new Error(body.error || "No se pudo generar la imagen."); }
  return res.blob();
}
export const getAlertasMeteorologicasCatalogo = () => getEstatico(`${API_URL}/api/alertas-meteorologicas/catalogo`);
export const getAlertasMeteorologicasGeojson = () => getEstatico(`${API_URL}/api/alertas-meteorologicas/geojson`);
export async function getAlertasMeteorologicasActual(){const r=await fetch(`${API_URL}/api/alertas-meteorologicas/actual`,{cache:"no-store"});return r.status===404?null:handleJson(r);}
/** Publica el mapa manual para `periodo`, visible hasta `vigenteHasta` (ISO); `reemplazar`: ids de vigentes que saca. */
export async function publicarAlertasMeteorologicas(zonas,iconos,{periodo,vigenteHasta,reemplazar=[],enFilaDe=null,tramos=null,smn=null,inicio=null}){return handleJson(await fetch(`${API_URL}/api/alertas-meteorologicas/publicar`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({zonas,iconos,periodo,vigenteHasta,reemplazar,enFilaDe,...(tramos?{tramos}:{}),...(smn?{smn}:{}),...(inicio?{inicio}:{})}),...CON_SESION}));}
/** Panel: { vigentes, enFila } — las que se ven y las que esperan a que termine otra. */
export async function getAlertasMeteorologicasPendientes(){return handleJson(await fetch(`${API_URL}/api/alertas-meteorologicas/pendientes`,{cache:"no-store",...CON_SESION}));}
/** Publicaciones manuales vigentes (público, lo usa el iframe). [] = ninguna. */
export async function getAlertasMeteorologicasVigentes(){
  const reales=(await handleJson(await fetch(`${API_URL}/api/alertas-meteorologicas/vigentes`,{cache:"no-store"}))).publicaciones;
  // Modo demostración (?demo=1, ver lib/demo.js): se suma la alerta de prueba si está activada.
  if(!enDemo()||!leerDemo().alerta)return reales;
  return [...reales,...alertaDePrueba((await getAlertasMeteorologicasCatalogo()).departamentos)];
}
export async function borrarAlertaMeteorologica(id){return handleJson(await fetch(`${API_URL}/api/alertas-meteorologicas/publicaciones/${id}`,{method:"DELETE",...CON_SESION}));}
export async function despublicarAlertaMeteorologica(id){return handleJson(await fetch(`${API_URL}/api/alertas-meteorologicas/publicaciones/${id}/despublicar`,{method:"POST",...CON_SESION}));}
/** Placas de una alerta publicada (vigencia, recomendaciones, aviso de alerta): { tipo, nivel, datos } + vistaPrevia o confirmarToken. */
export async function generarPlacaAlerta(publicacionId, payload) {
  return handleJson(await fetch(`${API_URL}/api/alertas-meteorologicas/publicaciones/${publicacionId}/placas`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), ...CON_SESION }));
}
/** Con qué arrancar cada placa: { ultimos: { [tipo]: datos }, recomendaciones, iconos, limites }. */
export async function getUltimosPlacasAlerta() {
  return handleJson(await fetch(`${API_URL}/api/alertas-meteorologicas/placas/ultimos`, { cache: 'no-store', ...CON_SESION }));
}
export const urlIconoPlacaAlerta = (nombre) => `${API_URL}/api/alertas-meteorologicas/placas/iconos/${nombre}.png`;
/** Fija una alerta (vigente o en fila) en el mapa público; null = automático por vigencia. */
export async function fijarAlertaMeteorologica(id) {
  return handleJson(await fetch(`${API_URL}/api/alertas-meteorologicas/fijada`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }), ...CON_SESION }));
}
/** Saca una placa de la tarjeta de su alerta (no la borra de las redes). */
export async function eliminarPlacaAlerta(id) {
  return handleJson(await fetch(`${API_URL}/api/alertas-meteorologicas/placas/${id}`, { method: 'DELETE', ...CON_SESION }));
}
export async function cambiarVigenciaAlerta(publicacionId, vigenteHasta) {
  return handleJson(await fetch(`${API_URL}/api/alertas-meteorologicas/publicaciones/${publicacionId}/vigencia`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ vigenteHasta }), ...CON_SESION }));
}
export async function cambiarLeyendaAlerta(publicacionId, periodo) {
  return handleJson(await fetch(`${API_URL}/api/alertas-meteorologicas/publicaciones/${publicacionId}/leyenda`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ periodo }), ...CON_SESION }));
}
export async function cambiarLeyendasAlerta(publicacionId, leyendas) {
  return handleJson(await fetch(`${API_URL}/api/alertas-meteorologicas/publicaciones/${publicacionId}/leyendas`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ leyendas }), ...CON_SESION }));
}
export async function cambiarTramosAlerta(publicacionId, tramos) {
  return handleJson(await fetch(`${API_URL}/api/alertas-meteorologicas/publicaciones/${publicacionId}/tramos`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tramos }), ...CON_SESION }));
}
export async function cambiarMapaAlerta(publicacionId, zonas, iconos) {
  return handleJson(await fetch(`${API_URL}/api/alertas-meteorologicas/publicaciones/${publicacionId}/mapa`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ zonas, iconos }), ...CON_SESION }));
}
/** Notificaciones del usuario: { notificaciones, nuevas, nuevasPorTipo } (ver mapa-backend/src/lib/notificacionesStore.js). */
export async function getNotificaciones() {
  return handleJson(await fetch(`${API_URL}/api/notificaciones`, { cache: 'no-store', ...CON_SESION }));
}
/** Marca como leídas: { ids: [..] } | { tipo: 'acp' } | { todas: true }. */
export async function marcarNotificacionesLeidas(cuerpo) {
  return handleJson(await fetch(`${API_URL}/api/notificaciones/leer`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo), ...CON_SESION }));
}
export async function generarPlaca(payload) {
  return handleJson(await fetch(`${API_URL}/api/alertas-meteorologicas/placa`, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),...CON_SESION}));
}
export async function generarAvisoCortoPlazo(payload) {
  return handleJson(await fetch(`${API_URL}/api/avisos-corto-plazo/generar`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload), ...CON_SESION,
  }));
}
export async function publicarAvisoCortoPlazo(id, vigenteHasta) {
  return handleJson(await fetch(`${API_URL}/api/avisos-corto-plazo/${id}/publicar`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ vigenteHasta }), ...CON_SESION,
  }));
}
/** Publica un aviso del SMN en el mapa público sin armar la placa de redes. payload: { smnId, poligono, partes, vigenteHasta }. */
export async function publicarAvisoSmnDirecto(payload) {
  return handleJson(await fetch(`${API_URL}/api/avisos-corto-plazo/publicar-smn`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), ...CON_SESION,
  }));
}
export async function despublicarAvisoCortoPlazo(id) {
  return handleJson(await fetch(`${API_URL}/api/avisos-corto-plazo/${id}/despublicar`, { method: "POST", ...CON_SESION }));
}
/** Aviso especial (texto libre + captura opcional + fondo). `opciones`: { vistaPrevia: true } o { confirmarToken }
 * — al confirmar no se reenvía la imagen: el backend guarda la vista previa ya generada. */
export async function generarAvisoEspecial({ texto, emitidoEn, imagen, titulo = "", subtitulo = "", colorTitulo = "Blanco", colorTexto = "Blanco", colorEmision = "Blanco", fondo = "rayos", icono = "tormentas", lineas = [] }, { vistaPrevia = false, confirmarToken = null } = {}) {
  const form = new FormData();
  form.append("texto", texto);
  form.append("fondo", fondo || "rayos");
  form.append("icono", icono || "tormentas");
  if (lineas?.length) form.append("lineas", JSON.stringify(lineas));
  form.append("emitidoEn", emitidoEn);
  form.append("titulo", titulo);
  form.append("subtitulo", subtitulo);
  form.append("colorTitulo", colorTitulo || "Blanco");
  form.append("colorTexto", colorTexto || "Blanco");
  form.append("colorEmision", colorEmision || "Blanco");
  if (confirmarToken) form.append("confirmarToken", confirmarToken);
  else { if (imagen) form.append("imagen", imagen); if (vistaPrevia) form.append("vistaPrevia", "true"); }
  return handleJson(await fetch(`${API_URL}/api/avisos-especiales/generar`, { method: "POST", body: form, ...CON_SESION }));
}
/** Placa «Monitoreo de precipitaciones». `opciones`: { vistaPrevia: true } o { confirmarToken } (al confirmar se guarda la vista previa ya generada). */
export async function generarPlacaPrecipitaciones({ subtitulo, periodo, fondo, filas, columnas }, { vistaPrevia = false, confirmarToken = null } = {}) {
  const res = await fetch(`${API_URL}/api/placas-precipitaciones/generar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subtitulo, periodo, fondo, filas, columnas, ...(confirmarToken ? { confirmarToken } : vistaPrevia ? { vistaPrevia: true } : {}) }), ...CON_SESION });
  return handleJson(res);
}
/** Placas de precipitaciones ya generadas (las más nuevas primero): [{ id, generadoEn, periodo, subtitulo, generadoPorEmail, feedUrl, historiasUrl }]. */
export async function getHistorialPlacasPrecipitaciones() {
  return (await handleJson(await fetch(`${API_URL}/api/placas-precipitaciones/historial`, { cache: "no-store", ...CON_SESION }))).historial;
}
/** Borra del todo una placa de precipitaciones del registro (no la saca de las redes). */
export async function borrarPlacaPrecipitaciones(id) {
  return handleJson(await fetch(`${API_URL}/api/placas-precipitaciones/${id}`, { method: "DELETE", ...CON_SESION }));
}
/** Avisos publicados y todavía vigentes (público, lo usa el iframe). [] = ninguno. */
export async function getAvisosCortoPlazoVigentes() {
  const reales = (await handleJson(await fetch(`${API_URL}/api/avisos-corto-plazo/vigentes`, { cache: "no-store" }))).avisos;
  return enDemo() && leerDemo().acp ? [...reales, ...acpDePrueba()] : reales; // modo demostración
}
/** La última emisión del SMN como base de una alerta (con sus horarios) y si ya está en la pila o corrige a una publicada. */
export async function getAlertasSmnRecibidas(){return handleJson(await fetch(`${API_URL}/api/alertas-meteorologicas/smn/recibidas`,{cache:'no-store',...CON_SESION}));}
export async function getSmnAlertas() { return handleJson(await fetch(`${API_URL}/api/alertas-meteorologicas/smn`,{cache:'no-store'})); }
export async function actualizarSmnAlertas() { return handleJson(await fetch(`${API_URL}/api/alertas-meteorologicas/smn/actualizar`, { method: 'POST', cache: 'no-store' })); }

export async function generarCodigoRecuperacion(usuarioId, telefono) {
  return handleJson(await fetch(`${API_URL}/api/auth/usuarios/${encodeURIComponent(usuarioId)}/recuperacion`, {
    method: "POST", headers: { "Content-Type": "application/json" }, ...CON_SESION,
    body: JSON.stringify({ identidadVerificada: true, telefono }),
  }));
}
export async function recuperarPassword({ codigo, password, repetirPassword }) {
  return handleJson(await fetch(`${API_URL}/api/auth/recuperacion`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ codigo, password, repetirPassword }),
  }));
}

// --- Registro histórico y estadísticas ------------------------------------

export const getCatalogoEventos = () => getEstatico(`${API_URL}/api/catalogo-eventos`);

export async function getEventosClimaticos(filtros = {}) {
  const q = new URLSearchParams(Object.fromEntries(Object.entries(filtros).filter(([, v]) => v)));
  const res = await fetch(`${API_URL}/api/eventos-climaticos?${q}`, CON_SESION);
  return handleJson(res);
}
export async function getEventosClimaticosPublicos(filtros = {}) {
  const q = new URLSearchParams(Object.fromEntries(Object.entries(filtros).filter(([, v]) => v)));
  const res = await fetch(`${API_URL}/api/eventos-climaticos/publicos?${q}`, { cache: "no-store" });
  return handleJson(res);
}
export async function crearEventoClimatico(datos) {
  return handleJson(await fetch(`${API_URL}/api/eventos-climaticos`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(datos), ...CON_SESION,
  }));
}
export async function publicarEventoClimatico(id) {
  return handleJson(await fetch(`${API_URL}/api/eventos-climaticos/${id}/publicar`, { method: "POST", ...CON_SESION }));
}
export async function despublicarEventoClimatico(id) {
  return handleJson(await fetch(`${API_URL}/api/eventos-climaticos/${id}/despublicar`, { method: "POST", ...CON_SESION }));
}

export async function getEstacionesClimaticas() {
  return handleJson(await fetch(`${API_URL}/api/registros-climaticos/estaciones`, { cache: "no-store" }));
}
export async function getEstacionesHistoricas() {
  return handleJson(await fetch(`${API_URL}/api/estaciones-historicas`, { cache: 'no-store' }));
}
export async function getSerieEstacionHistorica(id, desde, hasta) {
  const q = new URLSearchParams({ ...(desde ? { desde } : {}), ...(hasta ? { hasta } : {}) });
  return handleJson(await fetch(`${API_URL}/api/estaciones-historicas/${encodeURIComponent(id)}/serie?${q}`, { cache: 'no-store' }));
}
export async function getComparacionEstacionesHistoricas(desde, hasta) {
  const q = new URLSearchParams({ ...(desde ? { desde } : {}), ...(hasta ? { hasta } : {}) });
  return handleJson(await fetch(`${API_URL}/api/estaciones-historicas/comparacion?${q}`, { cache: 'no-store' }));
}
export async function getSerieClimatica(estacion, desde, hasta) {
  const q = new URLSearchParams({ estacion, ...(desde ? { desde } : {}), ...(hasta ? { hasta } : {}) });
  return handleJson(await fetch(`${API_URL}/api/registros-climaticos/serie?${q}`, { cache: "no-store" }));
}
export async function getEstadisticasClimaticas() {
  return handleJson(await fetch(`${API_URL}/api/registros-climaticos/estadisticas`, { cache: "no-store" }));
}
export async function cargarRegistroClimaticoManual(datos) {
  return handleJson(await fetch(`${API_URL}/api/registros-climaticos`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(datos), ...CON_SESION,
  }));
}
export async function detectarColumnasCsv(archivo) {
  const form = new FormData();
  form.append("archivo", archivo);
  return handleJson(await fetch(`${API_URL}/api/registros-climaticos/detectar-columnas`, { method: "POST", body: form, ...CON_SESION }));
}
export async function importarCsvClimatico(archivo, mapeo) {
  const form = new FormData();
  form.append("archivo", archivo);
  form.append("mapeo", JSON.stringify(mapeo));
  return handleJson(await fetch(`${API_URL}/api/registros-climaticos/importar`, { method: "POST", body: form, ...CON_SESION }));
}

export async function getCuencas() { return handleJson(await fetch(`${API_URL}/api/cuencas`, { cache: 'no-store' })); }
export async function actualizarCuencas() { return handleJson(await fetch(`${API_URL}/api/cuencas/actualizar`, { method: 'POST', cache: 'no-store' })); }

// --- Publicar placas en redes (Facebook / Instagram / Telegram) ---
export async function getRedesEstado() {
  return handleJson(await fetch(`${API_URL}/api/redes/estado`, { cache: "no-store", ...CON_SESION }));
}
export async function getRedesPublicaciones(feedUrl, historiasUrl) {
  const q = new URLSearchParams({ feedUrl, historiasUrl });
  return handleJson(await fetch(`${API_URL}/api/redes/publicaciones?${q}`, { cache: "no-store", ...CON_SESION }));
}
// Un 409 trae `yaPublicado` (la placa ya salió): se relanza el error con ese detalle.
export async function publicarEnRedes(payload) {
  const res = await fetch(`${API_URL}/api/redes/publicar`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload), ...CON_SESION,
  });
  if (res.status === 409) {
    const body = await res.json().catch(() => ({}));
    throw Object.assign(new Error(body.error || "Ya publicada."), { yaPublicado: body.yaPublicado || [] });
  }
  return handleJson(res);
}

// --- Precipitaciones (módulo «tabla-precipitaciones») ---
/** Planilla de precipitaciones. Pública: estaciones con sus medias y, con rango, los mm de cada día [[estacionId, fecha, mm]]. */
export async function getPrecipitaciones({ desde, hasta } = {}) {
  const q = new URLSearchParams(Object.fromEntries(Object.entries({ desde, hasta }).filter(([, v]) => v)));
  return handleJson(await fetch(`${API_URL}/api/precipitaciones/datos?${q}`, { cache: "no-store" }));
}
/** Lo que se está cargando (borrador), para la planilla y el informe del panel. */
export async function getPrecipitacionesBorrador({ desde, hasta } = {}) {
  const q = new URLSearchParams(Object.fromEntries(Object.entries({ desde, hasta }).filter(([, v]) => v)));
  return handleJson(await fetch(`${API_URL}/api/precipitaciones/borrador?${q}`, { cache: "no-store", ...CON_SESION }));
}
/** Cuándo se publicó por última vez y cuántos cambios hay sin publicar. */
export async function getEstadoPublicacionPrecipitaciones() { return handleJson(await fetch(`${API_URL}/api/precipitaciones/publicacion`, { cache: "no-store", ...CON_SESION })); }
/** Copia el borrador a la tabla y el mapa públicos. */
export async function publicarPrecipitaciones() { return handleJson(await fetch(`${API_URL}/api/precipitaciones/publicar`, { method: "POST", ...CON_SESION })); }
const JSON_SESION = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), ...CON_SESION });
export const guardarPrecipitacionesDiarias = async (cambios) => handleJson(await fetch(`${API_URL}/api/precipitaciones/diarias`, JSON_SESION("PUT", { cambios })));
export const crearEstacionPrecipitaciones = async (e) => handleJson(await fetch(`${API_URL}/api/precipitaciones/estaciones`, JSON_SESION("POST", e)));
export const corregirEstacionPrecipitaciones = async (id, c) => handleJson(await fetch(`${API_URL}/api/precipitaciones/estaciones/${id}`, JSON_SESION("PATCH", c)));
export const quitarEstacionPrecipitaciones = async (id) => handleJson(await fetch(`${API_URL}/api/precipitaciones/estaciones/${id}`, { method: "DELETE", ...CON_SESION }));
export const ordenarEstacionesPrecipitaciones = async (ids) => handleJson(await fetch(`${API_URL}/api/precipitaciones/orden`, JSON_SESION("PUT", { ids })));
export const guardarMediasPrecipitaciones = async (id, medias) => handleJson(await fetch(`${API_URL}/api/precipitaciones/estaciones/${id}/medias`, JSON_SESION("PUT", { medias })));
export async function leerExcelPrecipitaciones(archivo) {
  const f = new FormData(); f.append("archivo", archivo);
  return handleJson(await fetch(`${API_URL}/api/precipitaciones/importar/leer`, { method: "POST", body: f, ...CON_SESION }));
}
export const aplicarImportacionPrecipitaciones = async (estaciones) => handleJson(await fetch(`${API_URL}/api/precipitaciones/importar/aplicar`, JSON_SESION("POST", { estaciones })));
/** Baja el Excel con fórmulas: { desde, hasta, estaciones: [ids], informe: true|false, borrador: true|false }. Sin `borrador`, lo publicado. */
export async function descargarExcelPrecipitaciones({ desde, hasta, estaciones, informe = false, borrador = false }) {
  const q = new URLSearchParams({ desde, hasta, ...(estaciones?.length && { estaciones: estaciones.join(",") }), ...(informe && { informe: "1" }) });
  const r = await fetch(`${API_URL}/api/precipitaciones/${borrador ? "excel-borrador" : "excel"}?${q}`, borrador ? CON_SESION : undefined);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "No se pudo armar el Excel.");
  const url = URL.createObjectURL(await r.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: `precipitaciones-${desde}-a-${hasta}.xlsx` });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// --- Ensamble multimodelo (en desarrollo, módulo «ensamble») ---
export async function getEnsamble({ desde, hasta, modelos, intervalo = "dia" }) {
  return handleJson(await fetch(`${API_URL}/api/ensamble?desde=${encodeURIComponent(desde)}&hasta=${encodeURIComponent(hasta)}&intervalo=${encodeURIComponent(intervalo)}&modelos=${encodeURIComponent(modelos.join(","))}`, { cache: "no-store", ...CON_SESION }));
}
// Qué descargó el servidor de cada modelo (corrida, última descarga, próxima estimada) y búsqueda inmediata de corridas nuevas.
export async function getEnsambleEstado() {
  return handleJson(await fetch(`${API_URL}/api/ensamble/estado`, { cache: "no-store", ...CON_SESION }));
}
export async function actualizarEnsamble() {
  return handleJson(await fetch(`${API_URL}/api/ensamble/actualizar`, { method: "POST", cache: "no-store", ...CON_SESION }));
}
export async function getEnsambleProgreso() {
  return handleJson(await fetch(`${API_URL}/api/ensamble/progreso`, { cache: "no-store", ...CON_SESION }));
}

// Informe de pronóstico del cajón del ensamble: valores propuestos por los modelos.
export async function proponerInforme({ emision, diaTablas, modelos, diasExtendido }) {
  return handleJson(await fetch(`${API_URL}/api/ensamble/informe/propuesta`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ emision, diaTablas, modelos, diasExtendido }), cache: "no-store", ...CON_SESION }));
}

// --- Informe mensual (módulo «informe-mensual»): uno por mes y año, con los mapas dentro como data URL ---
export const listarInformesMensuales = async () => (await handleJson(await fetch(`${API_URL}/api/informe-mensual`, { cache: "no-store", ...CON_SESION }))).informes;
/** El informe guardado de ese mes ({ borrador, actualizadoPor, actualizadoEn }) o null si todavía no hay. */
export async function getInformeMensual(anio, mes) {
  const r = await fetch(`${API_URL}/api/informe-mensual/${anio}/${mes}`, { cache: "no-store", ...CON_SESION });
  return r.status === 404 ? null : handleJson(r);
}
export const guardarInformeMensual = async (anio, mes, borrador) => handleJson(await fetch(`${API_URL}/api/informe-mensual/${anio}/${mes}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ borrador }), ...CON_SESION }));
export const borrarInformeMensual = async (anio, mes) => handleJson(await fetch(`${API_URL}/api/informe-mensual/${anio}/${mes}`, { method: "DELETE", ...CON_SESION }));
export async function generarInformeMensualPdf(borrador) {
  const r = await fetch(`${API_URL}/api/informe-mensual/pdf`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ borrador }), ...CON_SESION });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "No se pudo armar el PDF.");
  return r.blob();
}

// --- Informe semanal (misma pantalla, pestaña «Informe semanal»): uno por semana, identificada por el día en que empieza (AAAA-MM-DD) ---
export const listarInformesSemanales = async () => (await handleJson(await fetch(`${API_URL}/api/informe-semanal`, { cache: "no-store", ...CON_SESION }))).informes;
export async function getInformeSemanal(desde) {
  const r = await fetch(`${API_URL}/api/informe-semanal/${desde}`, { cache: "no-store", ...CON_SESION });
  return r.status === 404 ? null : handleJson(r);
}
export const guardarInformeSemanal = async (desde, borrador) => handleJson(await fetch(`${API_URL}/api/informe-semanal/${desde}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ borrador }), ...CON_SESION }));
export const borrarInformeSemanal = async (desde) => handleJson(await fetch(`${API_URL}/api/informe-semanal/${desde}`, { method: "DELETE", ...CON_SESION }));
// --- Resumen de eventos del período (ACP, alertas, avisos…) y su PDF ---
export const getInformeEventos = async (desde, hasta) => handleJson(await fetch(`${API_URL}/api/informe-eventos?desde=${desde}&hasta=${hasta}`, { cache: "no-store", ...CON_SESION }));
export async function generarInformeEventosPdf(desde, hasta) {
  const r = await fetch(`${API_URL}/api/informe-eventos/pdf`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ desde, hasta }), ...CON_SESION });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "No se pudo armar el PDF.");
  return r.blob();
}

// Previsión del tiempo: el informe armado en el panel, como PDF (cifrado y con marca de agua) y los datos del sol y la luna.
export async function generarInformePdf(informe) {
  const r = await fetch(`${API_URL}/api/pronostico/informe-pdf`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ informe }), ...CON_SESION });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "No se pudo armar el PDF.");
  return r.blob();
}

/** El mismo informe en Word (.docx editable, para los medios). */
/** Con `viejo`, el .docx en el formato viejo de la DGAT (sale junto con el nuevo). */
export async function generarInformeDocxPronostico(informe, viejo = false) {
  const r = await fetch(`${API_URL}/api/pronostico/informe-docx${viejo ? "?formato=viejo" : ""}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ informe }), ...CON_SESION });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "No se pudo armar el .docx.");
  return r.blob();
}

/** Las alertas meteorológicas que rigen en una fecha (publicadas, o la última del SMN si falta publicarla): para el campo «Alertas» de los informes. */
export async function getAlertasDelDia(fecha) { return handleJson(await fetch(`${API_URL}/api/pronostico/alertas-del-dia?fecha=${encodeURIComponent(fecha)}`, { cache: "no-store", ...CON_SESION })); }

/** El mismo informe en RTF. */
export async function generarInformeRtfPronostico(informe, viejo = false) {
  const r = await fetch(`${API_URL}/api/pronostico/informe-rtf${viejo ? "?formato=viejo" : ""}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ informe }), ...CON_SESION });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "No se pudo armar el .rtf.");
  return r.blob();
}

// Informes de pronóstico del día (tarjetas de «Previsión del tiempo»): borrador, PDF, lo publicado, correos y placa de cada uno.
const jsonInf = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), ...CON_SESION });
export async function getInformesPronostico() { return (await handleJson(await fetch(`${API_URL}/api/pronostico/informes`, { cache: "no-store", ...CON_SESION }))).informes; }
export async function crearInformePronostico(borrador) { return handleJson(await fetch(`${API_URL}/api/pronostico/informes`, jsonInf("POST", { borrador }))); }
export async function guardarInformePronostico(id, borrador) { return handleJson(await fetch(`${API_URL}/api/pronostico/informes/${id}`, jsonInf("PUT", { borrador }))); }
export async function borrarInformePronostico(id) {
  const r = await fetch(`${API_URL}/api/pronostico/informes/${id}`, { method: "DELETE", ...CON_SESION });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "No se pudo borrar el informe.");
}
export async function marcarInformePublicado(id, publicadoEn) { return handleJson(await fetch(`${API_URL}/api/pronostico/informes/${id}/publicado`, jsonInf("POST", { publicadoEn }))); }
export async function enviarInformePorCorreo(id, { asunto, cuerpo, ids }) { return handleJson(await fetch(`${API_URL}/api/pronostico/informes/${id}/enviar`, jsonInf("POST", { asunto, cuerpo, ids }))); }
/** El PDF de un informe guardado (Blob). */
export async function getPdfInformePronostico(id) {
  const r = await fetch(`${API_URL}/api/pronostico/informes/${id}/pdf`, { cache: "no-store", ...CON_SESION });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "No se pudo armar el PDF.");
  return r.blob();
}

// Inundaciones: monitor de arroyos internos (puntos con estación del SNIH y puntos sin sensor).
const jsonPost = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), ...CON_SESION });
export async function getArroyos() { return handleJson(await fetch(`${API_URL}/api/arroyos`, { cache: "no-store", ...CON_SESION })); }
export async function actualizarArroyos() { return handleJson(await fetch(`${API_URL}/api/arroyos/actualizar`, { method: "POST", cache: "no-store", ...CON_SESION })); }
export async function crearPuntoArroyo(punto) { return handleJson(await fetch(`${API_URL}/api/arroyos/puntos`, jsonPost("POST", punto))); }
export async function editarPuntoArroyo(id, punto) { return handleJson(await fetch(`${API_URL}/api/arroyos/puntos/${encodeURIComponent(id)}`, jsonPost("PUT", punto))); }
export async function borrarPuntoArroyo(id) {
  const res = await fetch(`${API_URL}/api/arroyos/puntos/${encodeURIComponent(id)}`, { method: "DELETE", ...CON_SESION });
  if (!res.ok) await handleJson(res);
}
/** Capas de apoyo del mapa de arroyos: "rutas", "puentes" o "criticos" (SIG de Vialidad Provincial). */
export function getCapaArroyos(capa) { return getEstatico(`${API_URL}/api/arroyos/capas/${capa}`); }
export async function getArroyosPublico() { return handleJson(await fetch(`${API_URL}/api/arroyos/publico`, { cache: "no-store" })); }
