/**
 * Diagnóstico del acceso a la casilla de Microsoft 365 (no imprime ningún secreto). Se corre donde estén cargadas las variables
 * MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET y MAIL_FROM, por ejemplo en el servidor:
 *
 *   docker compose exec backend node scripts/verificar-correo-microsoft.js
 *   docker compose exec backend node scripts/verificar-correo-microsoft.js --escritura   # además crea un borrador de prueba y lo borra
 *
 * Muestra: (1) si el token se pide bien, (2) qué permisos de aplicación tiene concedidos (Mail.Send, Mail.Read, Mail.ReadWrite),
 * (3) si se puede leer la bandeja de entrada de MAIL_FROM y cuántos mensajes tiene, y (4) con --escritura, si se puede escribir.
 * Importante: Mail.Read / Mail.ReadWrite de aplicación valen, por defecto, para TODAS las casillas de la organización; el
 * administrador tiene que limitarlos a esta casilla (política de acceso de aplicaciones de Exchange).
 */
const env = (k) => (process.env[k] || "").trim();
const GRAPH = "https://graph.microsoft.com/v1.0";
const ok = (t) => console.log(`  ✔ ${t}`), mal = (t) => console.log(`  ✘ ${t}`);

async function main() {
  const faltan = ["MS_TENANT_ID", "MS_CLIENT_ID", "MS_CLIENT_SECRET", "MAIL_FROM"].filter((k) => !env(k));
  if (faltan.length) { console.log(`Faltan variables: ${faltan.join(", ")}. Sin ellas el sistema no puede usar Microsoft 365.`); process.exit(1); }
  const buzon = env("MAIL_FROM");
  console.log(`Casilla: ${buzon}\n1) Token de la aplicación`);
  const r = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(env("MS_TENANT_ID"))}/oauth2/v2.0/token`, {
    method: "POST", body: new URLSearchParams({ client_id: env("MS_CLIENT_ID"), client_secret: env("MS_CLIENT_SECRET"), scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) { mal(`Microsoft rechazó el pedido: ${j.error_description || j.error || r.status}`.split("\r")[0]); process.exit(1); }
  ok("Token obtenido");
  const roles = JSON.parse(Buffer.from(j.access_token.split(".")[1], "base64url").toString()).roles || [];
  console.log("2) Permisos de aplicación concedidos");
  console.log(roles.length ? roles.map((x) => `  · ${x}`).join("\n") : "  (ninguno: falta dar el consentimiento del administrador)");
  for (const p of ["Mail.Send", "Mail.Read", "Mail.ReadWrite"]) (roles.includes(p) ? ok : mal)(`${p}${roles.includes(p) ? "" : " NO concedido"}`);

  const pedir = (metodo, ruta, cuerpo) => fetch(`${GRAPH}${ruta}`, { method: metodo, headers: { Authorization: `Bearer ${j.access_token}`, ...(cuerpo ? { "Content-Type": "application/json" } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  console.log("3) Lectura de la bandeja");
  const l = await pedir("GET", `/users/${encodeURIComponent(buzon)}/mailFolders/inbox?$select=displayName,totalItemCount,unreadItemCount`);
  const lj = await l.json().catch(() => ({}));
  if (l.ok) ok(`Se puede leer: ${lj.totalItemCount} mensajes, ${lj.unreadItemCount} sin leer`);
  else mal(`No se puede leer (${l.status}${lj.error?.code ? ` ${lj.error.code}` : ""}). ${l.status === 403 ? "Falta Mail.Read/Mail.ReadWrite, o una política de Exchange limita la aplicación a otra casilla." : ""}`);

  if (process.argv.includes("--escritura")) {
    console.log("4) Escritura (borrador de prueba, se borra enseguida)");
    const c = await pedir("POST", `/users/${encodeURIComponent(buzon)}/messages`, { subject: "[prueba de permisos – se borra solo]", isDraft: true });
    const cj = await c.json().catch(() => ({}));
    if (!c.ok) mal(`No se puede escribir (${c.status}${cj.error?.code ? ` ${cj.error.code}` : ""})`);
    else { const d = await pedir("DELETE", `/users/${encodeURIComponent(buzon)}/messages/${encodeURIComponent(cj.id)}`); ok(`Se puede escribir (borrador creado y ${d.ok ? "borrado" : "NO se pudo borrar: borralo a mano de Borradores"})`); }
  }
}
main().catch((e) => { console.error("Error:", e.message); process.exit(1); });
