import { esc } from "./ui";
import { asistente, opciones, leerOpciones, pasoVistaPrevia, htmlPlacaLista } from "./pasos";
import { pasoNiveles } from "./pasosMapa";
import { publicarEnRedes } from "./publicarEnRedes";
import { enFemenino } from "./nivelAlerta.js";
import { cambiarVigenciaPorPasos, recomendacionesPorPasos, avisoDeAlertaPorPasos, actualizacionNivelPorPasos } from "./asistentePlacasAlerta";

/**
 * Asistentes de «Alertas por temperaturas extremas» (calor o frío). Las placas de texto (vigencia, recomendaciones, aviso,
 * nivel) y las vigencias por nivel son las de las alertas meteorológicas (asistentePlacasAlerta.js, asistenteVigencias.js),
 * que hablan con `pub._api`; acá van sólo lo que cambia: elegir calor o frío, el mapa (sin fenómenos: el ícono es el del
 * tipo) y la placa del mapa (sin fondo de tormenta/nubes).
 */
export const TIPOS = { calor: { nombre: "Calor extremo", emoji: "☀️", hashtag: "#CalorExtremo" }, frio: { nombre: "Frío extremo", emoji: "❄️", hashtag: "#FrioExtremo" } };
const PUNTO = { Verde: "🟢", Amarillo: "🟡", Naranja: "🟠", Rojo: "🔴" };
const ACCION = { Amarillo: "Informate", Naranja: "Preparate", Rojo: "Seguí las instrucciones oficiales" };
const nivelMax = (zonas = []) => ["Rojo", "Naranja", "Amarillo"].find((n) => zonas.some((z) => z.categoria === n)) || "";
const lista = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} y ${xs.at(-1)}` : xs[0] || "");

/** Epígrafe para redes: «🔴 ALERTA ROJA POR CALOR EXTREMO», qué placa es, para cuándo y dónde. */
export function epigrafeExtremas({ alerta = "calor", tipo = "", nivel = "", periodo = "", departamentos = [] } = {}) {
  const t = TIPOS[alerta] || TIPOS.calor;
  return [
    `${PUNTO[nivel] || "⚠️"} ALERTA${nivel ? ` ${enFemenino(nivel).toUpperCase()}` : ""} POR ${t.nombre.toUpperCase()}${tipo ? `\n📌 ${tipo}` : ""}`,
    `${t.emoji} ${t.nombre}`,
    periodo && `📅 ${periodo}`,
    departamentos.length ? `📍 ${departamentos.length === 1 ? "Departamento" : "Departamentos"}: ${lista(departamentos)}` : "",
    ACCION[nivel] && `✅ ${ACCION[nivel]}`,
    `🏛️ Ministerio de Ecología y RNR de Misiones\n#AlertaMeteorológica ${t.hashtag} #Misiones`,
  ].filter(Boolean).join("\n\n");
}

const etiquetaNivel = (c) => (c.nombre === "Verde" ? "Verde · Sin alerta" : `${c.nombre} · ${c.accion}`);
const pasoTipo = {
  pregunta: "¿Qué tipo de alerta es?",
  ayuda: "Una alerta es de un solo tipo. Para el otro, se hace otra alerta.",
  html: (s) => opciones({ nombre: "tipo", tipo: "radio", items: Object.entries(TIPOS).map(([valor, t]) => ({ valor, titulo: `${t.emoji} ${t.nombre}`, detalle: valor === "calor" ? "Se ve con un sol" : "Se ve con un copo de nieve", marcada: s.tipo === valor })) }),
  leer: (popup) => ({ tipo: leerOpciones(popup, "tipo")[0] }),
  validar: (s) => (s.tipo ? null : "Elegí calor o frío."),
};

/**
 * Tipo (sólo en una alerta nueva: `elegirTipo`) y nivel de cada departamento. Sin `guardar`, deja el resultado como borrador
 * (`aplicar(zonas, tipo)`); con `guardar(zonas)` (alerta ya publicada) lo guarda directo en esa alerta.
 */
export function editarMapaExtremas({ catalogo, zonas, tipo = null, elegirTipo = false, aplicar, guardar = null }) {
  return asistente({
    estado: { zonas, tipo }, textoEnviar: guardar ? "Guardar en la alerta" : "Aplicar al mapa",
    pasos: [
      ...(elegirTipo ? [pasoTipo] : []),
      pasoNiveles({ catalogo, idComoTexto: true, permitirVacio: false, etiqueta: etiquetaNivel, ayuda: "Asigná el nivel de alerta a cada departamento (amarillo, naranja o rojo; verde = sin alerta). Podés usar «Poner todos en…»." }),
    ],
    enviar: async (s) => {
      if (guardar) {
        await guardar(s.zonas);
        return { tipo: "ok", titulo: "Mapa guardado", datos: true, html: "<p>La alerta ya tiene los colores nuevos y el mapa público los muestra. Si le habías puesto vigencias por nivel, revisalas con «Horarios por nivel»: las de los departamentos que cambiaron de color se borraron.</p>" };
      }
      aplicar(s.zonas, s.tipo);
      return { tipo: "ok", titulo: "Mapa actualizado", datos: true, html: "<p>El mapa ya muestra el borrador. Cuando esté listo, tocá «Publicar en la página».</p>" };
    },
  });
}

/** Placa del mapa: niveles → período → tamaño de letra → vista previa → confirmar. */
function crearPlacaMapaExtremas({ catalogo, tipo, inicial, vistaPrevia, guardar }) {
  const rango = catalogo.tamanoPeriodo || { min: 30, max: 100, predeterminado: 64 };
  const maxPeriodo = catalogo.maxPeriodo ?? 600;
  const cuerpo = (s) => ({ zonas: s.zonas, grupos: s.grupos || [], periodo: s.periodo, tamanoPeriodo: s.tamanoPeriodo });
  const pasos = [
    pasoNiveles({ catalogo, idComoTexto: true, permitirVacio: false, etiqueta: etiquetaNivel, ayuda: "El nivel de alerta de cada departamento en la placa." }),
    { pregunta: "¿Mostramos los grupos de riesgo?", ayuda: "Opcional, en calor y en frío: suma a la placa el muñequito de cada grupo, debajo del sol o del copo de nieve.",
      html: (s) => opciones({ nombre: "grupos", items: [{ valor: "ninos", titulo: "Niños y niñas", marcada: (s.grupos || []).includes("ninos") }, { valor: "mayores", titulo: "Personas mayores", marcada: (s.grupos || []).includes("mayores") }] }),
      leer: (popup) => ({ grupos: leerOpciones(popup, "grupos") }) },
    { pregunta: "¿Qué período cubre?", ayuda: "Por ejemplo: «Desde el lunes 23 hasta el miércoles 25». La letra se achica sola si el texto es largo.",
      html: (s) => `<textarea class="paso-texto" id="paso-periodo" maxlength="${maxPeriodo}" rows="4" data-foco>${esc(s.periodo)}</textarea>`,
      leer: (popup) => ({ periodo: popup.querySelector("#paso-periodo").value }),
      validar: (s) => (s.periodo.trim() ? null : "Escribí el período.") },
    { pregunta: "¿Qué tamaño de letra?", ayuda: "Del texto del período en la placa.",
      html: (s) => `<input class="paso-rango" id="paso-tamano" type="range" min="${rango.min}" max="${rango.max}" value="${s.tamanoPeriodo}"><p class="paso-rango-valor" id="paso-tamano-valor">${s.tamanoPeriodo} px</p>`,
      alMostrar: (popup) => { const r = popup.querySelector("#paso-tamano"), v = popup.querySelector("#paso-tamano-valor"); r.addEventListener("input", () => { v.textContent = `${r.value} px`; }); },
      leer: (popup) => ({ tamanoPeriodo: Number(popup.querySelector("#paso-tamano").value) }) },
    pasoVistaPrevia({ clave: (s) => JSON.stringify(cuerpo(s)), generar: (s) => vistaPrevia(cuerpo(s)) }),
  ];
  const enviar = async (s) => {
    const placa = await guardar(cuerpo(s), s.vista.token);
    const epigrafe = epigrafeExtremas({ alerta: tipo, nivel: nivelMax(s.zonas), periodo: s.periodo,
      departamentos: s.zonas.filter((z) => z.categoria && z.categoria !== "Verde").map((z) => catalogo.departamentos.find((d) => String(d.id) === String(z.id))?.nombre).filter(Boolean) });
    return { tipo: "ok", titulo: "¡La placa está lista!", datos: placa, html: htmlPlacaLista(placa),
      accion: { texto: "Publicar en redes", alHacer: () => ({ cerrar: true, luego: () => publicarEnRedes({ feedUrl: placa.feedUrl, historiasUrl: placa.historiasUrl, epigrafe }) }) } };
  };
  return asistente({ pasos, enviar, textoEnviar: "Confirmar y generar", estado: inicial, ancho: 760 });
}

/** `pub` ya trae `_api` (apiDe) y `tipo`. */
export function placaMapaExtremasPorPasos({ pub, catalogo, placa: editada = null, alTerminar }) {
  const zonas = catalogo.departamentos.map((d) => {
    const z = (pub.zonasBase || pub.zonas)?.find((x) => String(x.id) === String(d.id));
    return { id: String(d.id), categoria: !z || z.categoria === "Gris" ? "Verde" : z.categoria };
  });
  const inicial = editada ? { zonas: editada.datos.zonas, grupos: editada.datos.grupos || [], periodo: editada.datos.periodo, tamanoPeriodo: editada.datos.tamanoPeriodo ?? (catalogo.tamanoPeriodo?.predeterminado || 64) }
    : { zonas, grupos: [], periodo: pub.periodo || "Próximas 24 horas", tamanoPeriodo: catalogo.tamanoPeriodo?.predeterminado || 64 };
  return crearPlacaMapaExtremas({
    catalogo, tipo: pub.tipo, inicial,
    vistaPrevia: (c) => pub._api.generarPlacaAlerta(pub.id, { tipo: "mapa", datos: c, vistaPrevia: true }),
    guardar: async (c, token) => {
      const placa = await pub._api.generarPlacaAlerta(pub.id, { tipo: "mapa", datos: c, confirmarToken: token, ...(editada ? { reemplaza: editada.id } : {}) });
      alTerminar?.(placa);
      return placa;
    },
  });
}

/** El asistente de cada tipo de placa (para editar una ya generada). */
export const ASISTENTE_DE = { mapa: placaMapaExtremasPorPasos, vigencia: cambiarVigenciaPorPasos, recomendaciones: recomendacionesPorPasos, aviso: avisoDeAlertaPorPasos, nivel: actualizacionNivelPorPasos };
