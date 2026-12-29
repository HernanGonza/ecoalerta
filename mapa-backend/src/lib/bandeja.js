/**
 * Bandeja de correo de la casilla institucional (Microsoft 365, API Graph) para el módulo «Bandeja de correo»: carpetas, mensajes,
 * lectura con adjuntos, marcar leído, responder y redactar. Usa el mismo acceso de la aplicación que el envío de pronósticos
 * (lib/correo.js), pero necesita permisos de LECTURA además del de envío:
 *   Mail.ReadWrite (de aplicación, con consentimiento del administrador) y Mail.Send.
 * Aviso: esos permisos valen, por defecto, para TODAS las casillas de la organización; hay que pedirle al administrador que los
 * limite a MAIL_FROM (política de acceso de aplicaciones de Exchange).
 * Con BANDEJA_SIMULADA=1 (sólo desarrollo) se usa una casilla de muestra en memoria, para ver la pantalla sin Microsoft.
 */
const correo = require("./correo");

const MAX_ADJUNTO = 20 * 1024 * 1024;
const POR_PAGINA = 30;
const CARPETAS = [
  ["inbox", "Bandeja de entrada"], ["sentitems", "Enviados"], ["drafts", "Borradores"],
  ["archive", "Archivo"], ["junkemail", "Correo no deseado"], ["deleteditems", "Eliminados"],
];
const RE_ID = /^[A-Za-z0-9_=+\-]{1,400}$/; // los ids de Graph son base64 «url-safe»

const error = (status, mensaje) => Object.assign(new Error(mensaje), { status });
const simulada = () => process.env.BANDEJA_SIMULADA === "1" && process.env.NODE_ENV !== "production";
const buzon = () => `/users/${encodeURIComponent(process.env.MAIL_FROM || "")}`;
const idValido = (id) => typeof id === "string" && RE_ID.test(id);

/** El error de Graph pasa tal cual, salvo el 403 de lectura, que es el caso esperable hasta que el administrador dé el permiso. */
function traducir(e) {
  if (e.graphStatus === 403) return error(403, "La aplicación todavía no tiene permiso para leer esta casilla. Pedile al administrador de Microsoft 365 el permiso «Mail.ReadWrite» (de aplicación, con consentimiento) limitado a la casilla de Alerta Temprana.");
  if (e.graphStatus === 404) return error(404, "Ese mensaje o carpeta ya no existe (puede haberse movido o borrado).");
  return e;
}
const envolver = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { throw traducir(e); } };

const persona = (p) => ({ nombre: p?.emailAddress?.name || "", email: p?.emailAddress?.address || "" });
const resumen = (m) => ({
  id: m.id, asunto: m.subject || "(sin asunto)", de: persona(m.from), para: (m.toRecipients || []).map(persona),
  fecha: m.receivedDateTime || m.sentDateTime || null, leido: m.isRead !== false, conAdjuntos: !!m.hasAttachments,
  vista: (m.bodyPreview || "").replace(/\s+/g, " ").trim().slice(0, 140), importante: m.importance === "high",
});
const SELECT_LISTA = "id,subject,from,toRecipients,receivedDateTime,sentDateTime,isRead,hasAttachments,bodyPreview,importance";

// --- Microsoft Graph ------------------------------------------------------------------------------------------------------
const graph = {
  async carpetas() {
    const r = await Promise.all(CARPETAS.map(async ([alias, nombre]) => {
      try { const f = await correo.graph("GET", `${buzon()}/mailFolders/${alias}?$select=id,totalItemCount,unreadItemCount`); return { id: alias, nombre, total: f.totalItemCount, noLeidos: f.unreadItemCount }; }
      catch (e) { if (e.graphStatus === 404) return null; throw e; } // «Archivo» puede no existir
    }));
    return r.filter(Boolean);
  },
  async mensajes({ carpeta, q, noLeidos, salto }) {
    const ps = [`$top=${POR_PAGINA + 1}`, `$skip=${salto}`, `$select=${SELECT_LISTA}`];
    if (q) ps.push(`$search="${q.replace(/["\\]/g, " ")}"`); // con $search Graph no admite $orderby ni $filter: se ordena por relevancia
    else { ps.push("$orderby=receivedDateTime desc"); if (noLeidos) ps.push("$filter=isRead eq false"); }
    const j = await correo.graph("GET", `${buzon()}/mailFolders/${carpeta}/messages?${ps.map((p) => p.replace(/ /g, "%20")).join("&")}`);
    const lista = (j.value || []).map(resumen).filter((m) => !(q && noLeidos) || !m.leido);
    return { mensajes: lista.slice(0, POR_PAGINA), hayMas: (j.value || []).length > POR_PAGINA };
  },
  async mensaje(id) {
    const [m, a] = await Promise.all([
      correo.graph("GET", `${buzon()}/messages/${id}?$select=${SELECT_LISTA},ccRecipients,body,replyTo,conversationId`),
      correo.graph("GET", `${buzon()}/messages/${id}/attachments?$select=id,name,contentType,size,isInline`),
    ]);
    return {
      ...resumen(m), cc: (m.ccRecipients || []).map(persona), cuerpo: { tipo: m.body?.contentType === "html" ? "html" : "texto", contenido: m.body?.content || "" },
      adjuntos: (a.value || []).map((x) => ({ id: x.id, nombre: x.name, tipo: x.contentType, tamano: x.size, enLinea: !!x.isInline })),
    };
  },
  async marcar(id, leido) { await correo.graph("PATCH", `${buzon()}/messages/${id}`, { isRead: !!leido }); },
  async adjunto(id, adjId) {
    const meta = await correo.graph("GET", `${buzon()}/messages/${id}/attachments/${adjId}?$select=id,name,contentType,size`);
    if (meta["@odata.type"] && meta["@odata.type"] !== "#microsoft.graph.fileAttachment") throw error(400, "Ese adjunto no se puede descargar (es un mensaje o un vínculo).");
    if (meta.size > MAX_ADJUNTO) throw error(413, "El adjunto es demasiado grande para bajarlo desde acá. Abrilo en Outlook.");
    const res = await correo.graphBinario(`${buzon()}/messages/${id}/attachments/${adjId}/$value`);
    return { nombre: meta.name, tipo: meta.contentType || "application/octet-stream", buffer: Buffer.from(await res.arrayBuffer()) };
  },
  async responder(id, { texto, todos }) { await correo.graph("POST", `${buzon()}/messages/${id}/${todos ? "replyAll" : "reply"}`, { comment: texto }); },
  async enviar({ para, cc, asunto, texto, adjuntos }) {
    const dir = (l) => l.map((email) => ({ emailAddress: { address: email } }));
    const mensaje = { subject: asunto, body: { contentType: "Text", content: texto }, toRecipients: dir(para), ccRecipients: dir(cc) };
    if (adjuntos.reduce((n, a) => n + a.buffer.length, 0) <= correo.LIMITE_ENVIO_DIRECTO) {
      await correo.graph("POST", `${buzon()}/sendMail`, { message: { ...mensaje, attachments: adjuntos.map((a) => ({ "@odata.type": "#microsoft.graph.fileAttachment", name: a.nombre, contentType: a.tipo, contentBytes: a.buffer.toString("base64") })) }, saveToSentItems: true });
      return;
    }
    // Adjuntos grandes: borrador → adjuntar por partes → enviar (si algo falla, el borrador no queda en la casilla).
    const b = await correo.graph("POST", `${buzon()}/messages`, mensaje);
    try { for (const a of adjuntos) await correo.adjuntar(process.env.MAIL_FROM, b.id, a); await correo.graph("POST", `${buzon()}/messages/${encodeURIComponent(b.id)}/send`); }
    catch (e) { correo.graph("DELETE", `${buzon()}/messages/${encodeURIComponent(b.id)}`).catch(() => {}); throw e; }
  },
};

// --- casilla de muestra (sólo desarrollo) ---------------------------------------------------------------------------------
const haceHoras = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const MUESTRA = [
  { id: "m1", carpeta: "inbox", subject: "Consulta por el pronóstico de la semana", from: ["Mariana López", "mlopez@ejemplo.gob.ar"], isRead: false, hasAttachments: true, receivedDateTime: haceHoras(1), html: "<p>Buenos días,</p><p>¿Nos pueden confirmar si el <b>jueves</b> hay alerta por tormentas en el norte? Adjunto el cronograma del operativo.</p><p>Gracias,<br>Mariana</p>", adjuntos: [{ id: "a1", name: "cronograma.txt", contentType: "text/plain", size: 41, texto: "Operativo del jueves 8:00 - Puerto Iguazú\n" }] },
  { id: "m2", carpeta: "inbox", subject: "Reporte de rutas cortadas", from: ["Defensa Civil", "defensacivil@ejemplo.gob.ar"], isRead: false, hasAttachments: false, receivedDateTime: haceHoras(5), texto: "Se informa corte de ruta 12 a la altura de Eldorado por crecida del arroyo. Se mantiene la vigilancia." },
  { id: "m3", carpeta: "inbox", subject: "Re: Placas para redes", from: ["Prensa", "prensa@ejemplo.gob.ar"], isRead: true, hasAttachments: false, receivedDateTime: haceHoras(30), texto: "Perfecto, las publicamos a las 18 h." },
  { id: "m4", carpeta: "sentitems", subject: "Pronóstico del día", from: ["Alerta Temprana", process.env.MAIL_FROM || "alertatemprana@ecologia.misiones.gob.ar"], isRead: true, hasAttachments: true, receivedDateTime: haceHoras(8), texto: "Adjuntamos el pronóstico del día.", adjuntos: [] },
];
const SIM = { mensajes: MUESTRA.map((m) => ({ ...m })), enviados: [] };
const aGraph = (m) => ({ id: m.id, subject: m.subject, from: { emailAddress: { name: m.from[0], address: m.from[1] } }, toRecipients: [{ emailAddress: { name: "Alerta Temprana", address: process.env.MAIL_FROM || "alertatemprana@ecologia.misiones.gob.ar" } }], receivedDateTime: m.receivedDateTime, isRead: m.isRead, hasAttachments: m.hasAttachments, bodyPreview: m.texto || m.html?.replace(/<[^>]+>/g, " ") || "" });
const simulado = {
  async carpetas() { return CARPETAS.map(([id, nombre]) => { const l = SIM.mensajes.filter((m) => m.carpeta === id); return { id, nombre, total: l.length, noLeidos: l.filter((m) => !m.isRead).length }; }); },
  async mensajes({ carpeta, q, noLeidos, salto }) {
    let l = SIM.mensajes.filter((m) => m.carpeta === carpeta).sort((a, b) => b.receivedDateTime.localeCompare(a.receivedDateTime));
    if (q) l = l.filter((m) => `${m.subject} ${m.from.join(" ")} ${m.texto || ""}`.toLowerCase().includes(q.toLowerCase()));
    if (noLeidos) l = l.filter((m) => !m.isRead);
    return { mensajes: l.slice(salto, salto + POR_PAGINA).map((m) => resumen(aGraph(m))), hayMas: l.length > salto + POR_PAGINA };
  },
  async mensaje(id) {
    const m = SIM.mensajes.find((x) => x.id === id); if (!m) throw error(404, "Ese mensaje ya no existe.");
    return { ...resumen(aGraph(m)), cc: [], cuerpo: m.html ? { tipo: "html", contenido: m.html } : { tipo: "texto", contenido: m.texto || "" }, adjuntos: (m.adjuntos || []).map((a) => ({ id: a.id, nombre: a.name, tipo: a.contentType, tamano: a.size, enLinea: false })) };
  },
  async marcar(id, leido) { const m = SIM.mensajes.find((x) => x.id === id); if (!m) throw error(404, "Ese mensaje ya no existe."); m.isRead = !!leido; },
  async adjunto(id, adjId) {
    const a = SIM.mensajes.find((x) => x.id === id)?.adjuntos?.find((x) => x.id === adjId); if (!a) throw error(404, "Ese adjunto ya no existe.");
    return { nombre: a.name, tipo: a.contentType, buffer: Buffer.from(a.texto) };
  },
  async responder(id, { texto, todos }) { SIM.enviados.push({ tipo: todos ? "responder-a-todos" : "responder", id, texto }); },
  async enviar(datos) { SIM.enviados.push({ tipo: "nuevo", ...datos, adjuntos: datos.adjuntos.map((a) => a.nombre) }); },
};

const proveedor = () => (simulada() ? simulado : graph);
/** ¿Se puede usar? (Microsoft 365 configurado, o la casilla de muestra en desarrollo). */
const disponible = () => simulada() || correo.microsoftConfigurado();
const remitente = () => (simulada() ? process.env.MAIL_FROM || "alertatemprana@ecologia.misiones.gob.ar" : process.env.MAIL_FROM);

module.exports = {
  CARPETAS, POR_PAGINA, MAX_ADJUNTO, idValido, disponible, remitente, simulada, _SIM: SIM,
  carpetas: envolver((...a) => proveedor().carpetas(...a)),
  mensajes: envolver((...a) => proveedor().mensajes(...a)),
  mensaje: envolver((...a) => proveedor().mensaje(...a)),
  marcar: envolver((...a) => proveedor().marcar(...a)),
  adjunto: envolver((...a) => proveedor().adjunto(...a)),
  responder: envolver((...a) => proveedor().responder(...a)),
  enviar: envolver((...a) => proveedor().enviar(...a)),
};
