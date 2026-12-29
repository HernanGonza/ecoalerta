const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const express = require("express");

process.env.MAIL_FROM = "alertatemprana@ecologia.misiones.gob.ar";
// La sesión se simula: toda petición llega como superadmin.
const rAuth = path.join(__dirname, "../src/middleware/requireAuth.js");
require.cache[require.resolve(rAuth)] = { id: rAuth, filename: rAuth, loaded: true, exports: (req, res, next) => { req.usuario = { usuarioId: 1, rol: "superadmin", modulos: [] }; next(); } };
const correo = require("../src/lib/correo");
const bandeja = require("../src/lib/bandeja");

test("módulos: «bandeja-correo» está entre los asignables", () => {
  assert.ok(require("../src/lib/modulos").MODULOS.includes("bandeja-correo"));
});

test("con Graph: arma los pedidos y traduce la respuesta", async () => {
  delete process.env.BANDEJA_SIMULADA;
  const pedidos = [], original = correo.graph;
  correo.graph = async (metodo, ruta, cuerpo) => {
    pedidos.push([metodo, decodeURIComponent(ruta), cuerpo]);
    if (/\/mailFolders\/archive/.test(ruta)) throw Object.assign(new Error("x"), { graphStatus: 404 });
    if (/\/mailFolders\/\w+\?/.test(ruta)) return { totalItemCount: 10, unreadItemCount: 3 };
    if (/\/messages\?/.test(ruta)) return { value: Array.from({ length: 31 }, (_, i) => ({ id: `m${i}`, subject: i ? `Asunto ${i}` : "", isRead: i % 2 === 0, from: { emailAddress: { name: "Ana", address: "ana@x.gob.ar" } }, bodyPreview: "hola   mundo", hasAttachments: true })) };
    if (/\/attachments\?/.test(ruta)) return { value: [{ id: "a1", name: "x.pdf", contentType: "application/pdf", size: 5, isInline: false }] };
    if (/\/messages\/m1\?/.test(ruta)) return { id: "m1", subject: "Hola", body: { contentType: "html", content: "<p>Hola</p>" }, ccRecipients: [] };
    return {};
  };
  try {
    const c = await bandeja.carpetas();
    assert.equal(c.length, 5, "la carpeta que no existe se omite");
    assert.deepEqual(c[0], { id: "inbox", nombre: "Bandeja de entrada", total: 10, noLeidos: 3 });
    const l = await bandeja.mensajes({ carpeta: "inbox", q: "", noLeidos: true, salto: 30 });
    assert.equal(l.mensajes.length, 30);
    assert.equal(l.hayMas, true);
    assert.equal(l.mensajes[0].asunto, "(sin asunto)");
    assert.equal(l.mensajes[1].vista, "hola mundo");
    const url = pedidos.find((p) => /messages\?/.test(p[1]))[1];
    assert.match(url, /\$skip=30/); assert.match(url, /orderby=receivedDateTime desc/); assert.match(url, /filter=isRead eq false/);
    await bandeja.mensajes({ carpeta: "inbox", q: 'con "comillas"', noLeidos: false, salto: 0 });
    const busq = pedidos.filter((p) => /messages\?/.test(p[1])).pop()[1];
    assert.match(busq, /\$search="con  comillas "/); assert.doesNotMatch(busq, /orderby/);
    const m = await bandeja.mensaje("m1");
    assert.equal(m.cuerpo.tipo, "html"); assert.equal(m.adjuntos[0].nombre, "x.pdf");
    await bandeja.marcar("m1", true);
    assert.deepEqual(pedidos.pop().slice(0, 3), ["PATCH", "/users/alertatemprana@ecologia.misiones.gob.ar/messages/m1", { isRead: true }]);
    await bandeja.responder("m1", { texto: "gracias", todos: true });
    assert.deepEqual(pedidos.pop().slice(1), ["/users/alertatemprana@ecologia.misiones.gob.ar/messages/m1/replyAll", { comment: "gracias" }]);
    await bandeja.enviar({ para: ["a@x.gob.ar"], cc: [], asunto: "Hola", texto: "t", adjuntos: [{ nombre: "a.txt", tipo: "text/plain", buffer: Buffer.from("x") }] });
    const envio = pedidos.pop();
    assert.match(envio[1], /\/sendMail$/); assert.equal(envio[2].message.attachments[0].name, "a.txt"); assert.equal(envio[2].message.toRecipients[0].emailAddress.address, "a@x.gob.ar");
  } finally { correo.graph = original; }
});

test("sin el permiso de lectura el error explica qué pedirle al administrador", async () => {
  delete process.env.BANDEJA_SIMULADA;
  const original = correo.graph;
  correo.graph = async () => { throw Object.assign(new Error("La aplicación no tiene permiso"), { graphStatus: 403 }); };
  try { await assert.rejects(bandeja.carpetas(), (e) => e.status === 403 && /Mail\.ReadWrite/.test(e.message)); } finally { correo.graph = original; }
});

test("rutas: validan lo que llega y funcionan con la casilla de muestra", async () => {
  process.env.BANDEJA_SIMULADA = "1";
  const app = express(); app.use("/api", require("../src/routes/bandeja"));
  const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}/api/bandeja`;
  const j = async (u, o) => { const r = await fetch(base + u, o); return [r.status, await r.json().catch(() => null), r]; };
  try {
    assert.equal((await j("/estado"))[1].simulada, true);
    const [, cs] = await j("/carpetas"); assert.equal(cs.carpetas[0].noLeidos, 2);
    const [, ls] = await j("/mensajes?carpeta=inbox&noLeidos=1"); assert.equal(ls.mensajes.length, 2);
    assert.equal((await j("/mensajes?carpeta=../x"))[0], 400);
    assert.equal((await j("/mensajes?salto=-1"))[0], 400);
    const [, m1] = await j("/mensajes/m1"); assert.equal(m1.adjuntos.length, 1);
    assert.equal((await j("/mensajes/m1", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ leido: true }) }))[0], 200);
    assert.equal((await j("/mensajes/m1", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ leido: "sí" }) }))[0], 400);
    assert.equal((await j("/carpetas"))[1].carpetas[0].noLeidos, 1);
    const adj = await fetch(`${base}/mensajes/m1/adjuntos/a1`);
    assert.equal(adj.status, 200); assert.match(adj.headers.get("content-disposition"), /cronograma\.txt/); assert.match(await adj.text(), /Operativo/);
    assert.equal((await j("/mensajes/m1/responder", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto: "  " }) }))[0], 400);
    assert.equal((await j("/mensajes/m1/responder", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto: "Confirmado" }) }))[0], 200);
    const form = (campos) => { const f = new FormData(); for (const [k, v] of Object.entries(campos)) f.append(k, v); return { method: "POST", body: f }; };
    assert.equal((await j("/enviar", form({ para: "no-es-mail", asunto: "A", texto: "t" })))[0], 400);
    assert.equal((await j("/enviar", form({ para: "", asunto: "A", texto: "t" })))[0], 400);
    assert.equal((await j("/enviar", form({ para: "a@x.gob.ar, b@x.gob.ar", cc: "c@x.gob.ar", asunto: "Hola", texto: "Mensaje" })))[0], 200);
    const sim = bandeja._SIM.enviados;
    assert.deepEqual(sim.map((e) => e.tipo), ["responder", "nuevo"]);
    assert.deepEqual(sim[1].para, ["a@x.gob.ar", "b@x.gob.ar"]);
  } finally { srv.close(); delete process.env.BANDEJA_SIMULADA; }
});
