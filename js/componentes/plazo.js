import { PLAZO, ZONA_HORARIA } from "../config.js";
import { $ } from "../utilidades/dom.js";
import { MENSAJE_AFORO_LLENO } from "../validacion.js";

let aforoLleno = false;  // el servidor avisó que ya no quedan cupos

// Fecha del calendario en Colombia (aaaa-mm-dd), para saber si el cierre es hoy o mañana
const diaEnColombia = d => new Intl.DateTimeFormat("en-CA", { timeZone: ZONA_HORARIA }).format(d);

// Abre o cierra el formulario según la fecha. Devuelve true si se puede inscribir.
export function verificarPlazo(){
  const ahora = new Date(), plazo = $("plazo");
  if (ahora < PLAZO.inicio){ cerrar("Las inscripciones aún no han abierto", "Abren el " + PLAZO.textoInicio + "."); plazo.textContent = "Abre el " + PLAZO.textoInicio; return false; }
  if (ahora > PLAZO.cierre){ cerrar("Inscripciones cerradas", "El plazo terminó el " + PLAZO.textoCierre + " a las " + PLAZO.horaCierre + "."); plazo.textContent = "Plazo terminado"; return false; }
  if (aforoLleno){ cerrar("Aforo completo", MENSAJE_AFORO_LLENO); plazo.textContent = "Aforo completo"; return false; }
  const dias = Math.round((Date.parse(diaEnColombia(PLAZO.cierre)) - Date.parse(diaEnColombia(ahora))) / 86400000);
  plazo.innerHTML = dias <= 1
    ? "<span>Cierra</span><b>" + (dias === 0 ? "hoy" : "mañana") + "</b><span>" + PLAZO.horaCierreCorta + "</span>"
    : "<span>Plazo máximo:</span> <b>" + PLAZO.textoCierreCorto + "</b><span class=\"plazo-cuenta\">· quedan " + dias + " días</span>";
  return true;
}

function cerrar(titulo, texto){
  $("cerradoTitulo").textContent = titulo; $("cerradoTexto").textContent = texto;
  $("cerrado").classList.remove("hidden"); $("form").classList.add("hidden"); $("registro").classList.add("hidden");
  $("plazo").dataset.estado = "cerrado";
}

// El servidor respondió que ya no quedan cupos: el formulario se cierra como al terminar el plazo
export function cerrarPorAforo(){
  aforoLleno = true;
  verificarPlazo();
  $("cerrado").scrollIntoView({ block: "center" });
}

// Revisa el plazo al cargar y cada minuto, por si la página queda abierta al cierre
export function vigilarPlazo(){
  $("textoCierre").textContent = PLAZO.textoCierre;
  $("horaCierre").textContent = PLAZO.horaCierre;
  verificarPlazo();
  setInterval(verificarPlazo, 60000);
}
