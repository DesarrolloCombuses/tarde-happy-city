import { $ } from "../utilidades/dom.js";
import { AFORO } from "../config.js";
import { txtEdad, fmtHora } from "../utilidades/fechas.js";
import { listarFamilias, eliminarFamilia, escucharInscripciones, marcarAsistencia } from "../servicios/inscripciones.js";
import { generarCSV, descargarCSV } from "../servicios/exportacion.js";
import { mostrarMensaje } from "./mensajes.js";

// Listado del panel como checklist del ingreso al evento: una fila por hijo, agrupada por colaborador.
// En cada hijo se marca "Asistió" o "No asistió"; tocar otra vez el botón marcado lo deja pendiente.
let familias = [];
let filtro = "todos";   // "todos", "pendiente", "asistio" o "no_asistio"
const TEXTO_VACIO = "Todavía no hay inscritos. El primero aparecerá aquí.";
const ESTADOS = { asistio: "Asistió", no_asistio: "No asistió" };

const estadoDe = h => h.asistencia || "pendiente";
// Para buscar sin importar tildes ni mayúsculas
const normalizar = t => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// silencioso: recarga sin el aviso "Cargando…" (la usa el tiempo real)
export async function cargarListado({ silencioso = false } = {}){
  if (!silencioso){
    $("vacio").textContent = "Cargando inscripciones…";
    $("vacio").classList.remove("hidden");
  }
  try {
    familias = await listarFamilias();
  } catch(e){
    // Si ya había un listado, se deja a la vista; solo se avisa
    pintarListado();
    if (!familias.length) $("vacio").textContent = "No se pudo cargar el listado.";
    mostrarMensaje("err","No se pudo cargar el listado. Revisa tu conexión e intenta de nuevo.");
    return;
  }
  pintarListado();
}

// Colaboradores e hijos que coinciden con la búsqueda y el filtro. Si coincide el colaborador, se muestran todos sus hijos.
function visibles(){
  const q = normalizar($("buscar").value.trim());
  return familias.map(f => {
    const coincideFamilia = !q || normalizar(f.colaborador).includes(q) || f.ccColaborador.includes(q) || normalizar(f.cargo).includes(q);
    const candidatos = coincideFamilia ? f.hijos : f.hijos.filter(h => normalizar(h.nombres).includes(q));
    return { f, hijos: filtro === "todos" ? candidatos : candidatos.filter(h => estadoDe(h) === filtro) };
  }).filter(x => x.hijos.length);
}

function pintarContadores(){
  const todos = familias.flatMap(f => f.hijos);
  const cuenta = estado => todos.filter(h => estadoDe(h) === estado).length;
  $("cTodos").textContent = todos.length;
  $("cPendiente").textContent = cuenta("pendiente");
  $("cAsistio").textContent = cuenta("asistio");
  $("cNoAsistio").textContent = cuenta("no_asistio");
  document.querySelectorAll("[data-filtro]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.filtro === filtro)));
  return todos.length;
}

function pintarListado(){
  // Al volver a pintar se conserva el foco en el mismo botón (el tiempo real repinta mientras se marca)
  const foco = document.activeElement && document.activeElement.dataset.foco;
  const tb = $("tbody"); tb.textContent = "";
  const total = pintarContadores();
  const lista = visibles();
  const mostrados = lista.reduce((s, x) => s + x.hijos.length, 0);
  lista.forEach(({ f, hijos }) => hijos.forEach((h, i) => tb.appendChild(filaHijo(f, h, i === 0))));

  $("resumenLista").textContent = !familias.length ? ""
    : (mostrados === total ? "" : "Mostrando " + mostrados + " de " + total + " niños · ") + familias.length + (familias.length === 1 ? " colaborador inscrito." : " colaboradores inscritos.")
      + " Aforo: " + (familias.length + total) + " de " + AFORO + " personas.";
  $("vacio").textContent = familias.length ? "Nadie coincide con la búsqueda o el filtro." : TEXTO_VACIO;
  $("vacio").classList.toggle("hidden", mostrados > 0);
  if (foco){ const el = tb.querySelector('[data-foco="' + foco + '"]'); if (el) el.focus(); }
}

// Columnas: 1 colaborador, 2 hijo o hija, 3 edad, 4 asistencia, 5 eliminar (ver listado.css)
function filaHijo(f, h, primera){
  const tr = document.createElement("tr");
  if (primera) tr.className = "familia";
  const td0 = document.createElement("td");
  if (primera){
    td0.textContent = f.colaborador;
    const s = document.createElement("div"); s.className = "hint"; s.textContent = [f.cargo, "CC " + f.ccColaborador, "cel. " + f.celular].filter(Boolean).join(" · ");
    td0.appendChild(s);
    if (f.hijos.length > 1){
      const todos = document.createElement("button");
      todos.type = "button"; todos.className = "enlace"; todos.dataset.foco = "todos-" + f.id;
      todos.textContent = "Todos asistieron (" + f.hijos.length + ")";
      todos.addEventListener("click", () => marcar(f.hijos, "asistio", "todos los hijos de " + f.colaborador));
      td0.appendChild(todos);
    }
  }
  tr.appendChild(td0);
  // La etiqueta se muestra en celular, donde cada fila pasa a ser una tarjeta (ver listado.css)
  [["", h.nombres], ["Edad", txtEdad(h.edad)]].forEach(([etiqueta, t]) => {
    const td = document.createElement("td"); td.textContent = t;
    if (etiqueta) td.dataset.label = etiqueta;
    tr.appendChild(td);
  });
  tr.appendChild(celdaAsistencia(h));
  const td = document.createElement("td");
  if (primera) td.appendChild(botonEliminar(f));
  tr.appendChild(td);
  return tr;
}

function celdaAsistencia(h){
  const td = document.createElement("td");
  td.className = "celda-asistencia";
  const grupo = document.createElement("div");
  grupo.className = "asistencia"; grupo.setAttribute("role", "group"); grupo.setAttribute("aria-label", "Asistencia de " + h.nombres);
  [["asistio", "si"], ["no_asistio", "no"]].forEach(([estado, clase]) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "boton-asistencia " + clase; b.textContent = ESTADOS[estado];
    b.dataset.foco = clase + "-" + h.id;
    b.setAttribute("aria-pressed", String(h.asistencia === estado));
    b.addEventListener("click", () => marcar([h], h.asistencia === estado ? null : estado, h.nombres));
    grupo.appendChild(b);
  });
  td.appendChild(grupo);
  if (h.asistencia && h.asistenciaEn){
    const info = document.createElement("div"); info.className = "hint marca-info";
    info.textContent = fmtHora(h.asistenciaEn) + (h.asistenciaPor ? " · " + h.asistenciaPor.split("@")[0] : "");
    td.appendChild(info);
  }
  return td;
}

// Se pinta enseguida (sin esperar al servidor); si no se puede guardar, se devuelve como estaba y se avisa
async function marcar(hijos, estado, quien){
  const antes = hijos.map(h => [h, { asistencia: h.asistencia, asistenciaEn: h.asistenciaEn, asistenciaPor: h.asistenciaPor }]);
  const ahora = new Date().toISOString(), usuario = $("usuario").textContent;
  hijos.forEach(h => { h.asistencia = estado; h.asistenciaEn = estado && ahora; h.asistenciaPor = estado && usuario; });
  pintarListado();
  try {
    await marcarAsistencia(hijos.map(h => h.id), estado);
  } catch(e){
    antes.forEach(([h, previo]) => Object.assign(h, previo));
    pintarListado();
    mostrarMensaje("err","No se pudo guardar la asistencia de " + quien + ". Revisa tu conexión e intenta de nuevo.");
  }
}

function botonEliminar(f){
  const b = document.createElement("button");
  b.type = "button"; b.className = "eliminar"; b.textContent = "Eliminar";
  b.setAttribute("aria-label","Eliminar inscripción de " + f.colaborador);
  b.addEventListener("click", async () => {
    if (!confirm("¿Eliminar la inscripción de " + f.colaborador + " y sus " + f.hijos.length + " hijo(s)? No se puede deshacer.")) return;
    b.disabled = true;
    try {
      await eliminarFamilia(f.id);
    } catch(e){
      b.disabled = false;
      mostrarMensaje("err","No se pudo eliminar la inscripción de " + f.colaborador + ". " + (e.message || ""));
      return;
    }
    familias = familias.filter(x => x !== f);
    pintarListado();
    mostrarMensaje("ok","Se eliminó la inscripción de " + f.colaborador + ".");
  });
  return b;
}

// Tiempo real: con cada inscripción, eliminación o asistencia marcada el listado se recarga solo (agrupando cambios seguidos)
let dejarDeEscuchar = null;
let pendiente = null;
export async function activarTiempoReal(){
  if (dejarDeEscuchar) return;
  try {
    dejarDeEscuchar = await escucharInscripciones(
      () => { clearTimeout(pendiente); pendiente = setTimeout(() => cargarListado({ silencioso: true }), 800); },
      estado => $("enVivo").classList.toggle("hidden", estado !== "SUBSCRIBED")
    );
  } catch(e){
    $("enVivo").classList.add("hidden");
  }
}
export function desactivarTiempoReal(){
  clearTimeout(pendiente);
  if (dejarDeEscuchar){ dejarDeEscuchar(); dejarDeEscuchar = null; }
  $("enVivo").classList.add("hidden");
}

export function iniciarListado(){
  $("exportar").addEventListener("click", async () => {
    if (!familias.length){ mostrarMensaje("err","No hay inscritos para descargar."); return; }
    const resultado = await descargarCSV(generarCSV(familias));
    if (resultado === "copiado") mostrarMensaje("ok","Listado copiado. Pégalo en Excel o en un archivo .csv.");
    else if (resultado === "error") mostrarMensaje("err","No se pudo descargar ni copiar el listado en este navegador.");
  });
  $("actualizar").addEventListener("click", () => cargarListado());
  $("buscar").addEventListener("input", pintarListado);
  document.querySelectorAll("[data-filtro]").forEach(b => b.addEventListener("click", () => { filtro = b.dataset.filtro; pintarListado(); }));
}
