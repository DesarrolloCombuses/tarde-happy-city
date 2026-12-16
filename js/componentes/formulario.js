import { $, soloDigitos, marcarError, conEspera } from "../utilidades/dom.js";
import { txtEdad } from "../utilidades/fechas.js";
import * as reglas from "../validacion.js";
import { inscribir } from "../servicios/inscripciones.js";
import { agregarHijo, reiniciarHijos, tarjetas, campo, errorDe } from "./hijos.js";
import { iniciarColaborador, verificarColaborador, colaboradorActual, errorColaborador, rechazarColaborador, reiniciarColaborador } from "./colaborador.js";
import { irAPaso, pasoActual } from "./pasos.js";
import { verificarPlazo, cerrarPorAforo } from "./plazo.js";
import { mostrarMensaje } from "./mensajes.js";

// Inscripción en tres pasos: 1 cédula y celular, 2 todos los hijos, 3 confirmar que están todos y enviar.
// Cada colaborador se inscribe una sola vez (el servidor no deja repetir la cédula), por eso el paso 3 pide confirmar.
const form = $("form");
let hijosPorEnviar = [];

const ocultarMensaje = () => $("mensaje").classList.add("hidden");
const contarHijos = n => n === 1 ? "1 hijo o hija" : n + " hijos";

// Marca en rojo los campos con error y enfoca el primero. Devuelve true si no hay errores.
function revisar(campos){
  let primero = null;
  campos.forEach(([input, errEl, texto]) => { if (!marcarError(input, errEl, texto)) primero = primero || input; });
  if (primero) primero.focus();
  return !primero;
}

// Paso 1: cédula de un colaborador activo y celular
function validarColaborador(){
  return revisar([
    [$("ccColaborador"), $("e-ccColaborador"), reglas.validarCedula($("ccColaborador").value.trim()) || errorColaborador()],
    [$("celular"), $("e-celular"), reglas.validarCelular($("celular").value.trim())]
  ]);
}

// Paso 2: cada hijo, la declaración de parentesco y la autorización. Devuelve los hijos si todo está bien, o null.
function validarHijos(){
  const enEste = new Set(), campos = [];
  const hijos = tarjetas().map(card => {
    const c = n => campo(card, n);
    const e = n => errorDe(card, n);
    const nombres = c("nombres").value.trim().replace(/\s+/g, " ");  // sin espacios de más, igual que el servidor
    const clave = nombres.toLowerCase();                                // para detectar repetidos
    const ed = c("edad").value === "" ? null : Number(c("edad").value);

    campos.push([c("nombres"), e("nombres"), reglas.validarNombreHijo(nombres, { repetido: enEste.has(clave) })]);
    enEste.add(clave);
    campos.push([c("edad"), e("edad"), reglas.validarEdad(ed)]);

    return { nombres, edad: ed };
  });
  campos.push([$("declara"), $("e-declara"), reglas.validarDeclaracion($("declara").checked)]);
  campos.push([$("autoriza"), $("e-autoriza"), reglas.validarAutorizacion($("autoriza").checked)]);
  return revisar(campos) ? hijos : null;
}

// Lista de hijos para confirmar y para el mensaje final
function pintarLista(ul, hijos){
  ul.textContent = "";
  hijos.forEach(h => {
    const li = document.createElement("li");
    const nombre = document.createElement("strong"); nombre.textContent = h.nombres;
    const detalle = document.createElement("span"); detalle.textContent = txtEdad(h.edad);
    li.append(nombre, detalle);
    ul.appendChild(li);
  });
}

async function continuar(){
  if ($("continuar").disabled) return;
  // Si la cédula aún no se verificó (por ejemplo, se escribió muy rápido), se verifica ahora
  await conEspera($("continuar"), "Verificando…", verificarColaborador);
  if (!validarColaborador()) return;
  ocultarMensaje();
  const c = colaboradorActual();
  $("saludoNombre").textContent = c.nombre;
  $("saludoCargo").textContent = c.cargo || "Colaborador activo de Combuses";
  irAPaso(2);
}

function revisarInscripcion(){
  const hijos = validarHijos();
  if (!hijos){ mostrarMensaje("err","Revisa los campos marcados en rojo."); return; }
  ocultarMensaje();
  hijosPorEnviar = hijos;
  const n = hijos.length;
  $("confirmaTexto").textContent = colaboradorActual().nombre + ", vas a inscribir a " + contarHijos(n) + ":";
  pintarLista($("confirmaLista"), hijos);
  $("enviar").textContent = n === 1 ? "Sí, están todos: inscribir" : "Sí, están todos: inscribir a los " + n;
  irAPaso(3);
}

async function enviar(){
  if ($("enviar").disabled) return;
  const familia = {
    colaborador: colaboradorActual().nombre,
    ccColaborador: $("ccColaborador").value.trim(),
    celular: $("celular").value.trim(),
    declara: $("declara").checked,
    autoriza: $("autoriza").checked,
    hijos: hijosPorEnviar
  };
  const r = await conEspera($("enviar"), "Inscribiendo…", () => inscribir(familia));
  if (!r.ok){ mostrarRechazo(r); return; }
  mostrarListo(familia);
}

// Lleva al paso y al campo correspondiente lo que respondió el servidor. Los datos del formulario se conservan.
function mostrarRechazo(r){
  if (r.codigo === "no_es_empleado" || r.codigo === "ya_inscrito"){
    rechazarColaborador(r);
    irAPaso(1);
    $("ccColaborador").focus();
    mostrarMensaje("err", r.codigo === "ya_inscrito" ? reglas.MENSAJE_YA_INSCRITO : reglas.MENSAJE_NO_EMPLEADO);
    return;
  }
  if (r.codigo === "datos_invalidos"){
    // Los mensajes de los hijos empiezan por "Hijo o hija N"; los del colaborador (cédula, celular) van al paso 1
    irAPaso(/cédula|celular/i.test(r.mensaje || "") ? 1 : 2);
    mostrarMensaje("err", r.mensaje);
    return;
  }
  if (r.codigo === "demasiadas_consultas"){
    mostrarMensaje("err", reglas.MENSAJE_DEMASIADAS_CONSULTAS);
    return;
  }
  if (r.codigo === "aforo_lleno"){
    // Sin cupos para nadie (cada inscripción ocupa al menos 2): se cierra el formulario.
    // Si quedan algunos pero no alcanzan para todos los hijos, se avisa en el paso de los hijos.
    if ((r.libres || 0) < 2){ cerrarPorAforo(); return; }
    irAPaso(2);
    mostrarMensaje("err", reglas.mensajeAforoInsuficiente(r.libres, r.ocupa));
    return;
  }
  if (r.codigo === "fuera_de_plazo"){
    verificarPlazo();
    mostrarMensaje("err","Las inscripciones no están abiertas en este momento.");
    return;
  }
  mostrarMensaje("err", r.mensaje || "No se pudo guardar la inscripción. Intenta de nuevo.");
}

function mostrarListo(familia){
  const n = familia.hijos.length;
  ocultarMensaje();
  form.reset(); reiniciarHijos(); reiniciarColaborador(); irAPaso(1, { enfocar: false });
  form.classList.add("hidden");
  $("listoTexto").textContent = familia.colaborador + (n === 1 ? ", quedó inscrito 1 hijo o hija" : ", quedaron inscritos " + n + " hijos")
    + " para la tarde de juegos y diversión en Happy City:";
  pintarLista($("listoLista"), familia.hijos);
  $("listo").classList.remove("hidden");
  $("listo").scrollIntoView({ block: "start" });
  $("listo").focus({ preventScroll: true });
}

export function iniciarFormulario(){
  soloDigitos($("ccColaborador"));
  soloDigitos($("celular"));
  iniciarColaborador();
  $("agregar").addEventListener("click", () => { agregarHijo().querySelector("input").focus(); });
  $("cambiarCedula").addEventListener("click", () => { irAPaso(1); $("ccColaborador").focus(); });
  $("volver").addEventListener("click", () => irAPaso(2));
  $("otraInscripcion").addEventListener("click", () => {
    $("listo").classList.add("hidden");
    form.classList.remove("hidden");
    irAPaso(1);
    $("ccColaborador").focus();
  });

  // "Regístrate" del encabezado: lleva al campo de la cédula. Si la persona ya va en el paso 2 o 3, la lleva
  // a ese paso sin borrar lo escrito; si acaba de inscribirse, abre una inscripción nueva.
  $("registrate").addEventListener("click", ev => {
    ev.preventDefault();
    if (!$("listo").classList.contains("hidden")){ $("otraInscripcion").click(); return; }
    const paso = pasoActual();
    irAPaso(paso);
    if (paso === 1) $("ccColaborador").focus({ preventScroll: true });
  });

  // Enter o el botón principal de cada paso
  form.addEventListener("submit", ev => {
    ev.preventDefault();
    if (!verificarPlazo()) return;
    ({ 1: continuar, 2: revisarInscripcion, 3: enviar })[pasoActual()]();
  });

  agregarHijo();
  irAPaso(1, { enfocar: false });
}
