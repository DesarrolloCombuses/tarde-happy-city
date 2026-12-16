import { EDAD_MAX, AFORO } from "./config.js";

// Reglas del evento. Cada validador devuelve el mensaje de error, o "" si el valor es válido.
// El servidor repite estas reglas (supabase/migrations) y además revisa los duplicados contra la base.

// Colaborador. El nombre y el cargo los trae el servidor con la cédula.
export const validarCedula = cc =>
  /^\d{6,10}$/.test(cc) ? "" : "Escribe una cédula de 6 a 10 dígitos.";

export const validarCelular = cel =>
  /^3\d{9}$/.test(cel) ? "" : "Escribe un celular de 10 dígitos que empiece por 3.";

export const validarDeclaracion = declara =>
  declara ? "" : "El evento es solo para hijos e hijas de colaboradores: marca esta declaración para continuar.";

export const validarAutorizacion = autorizado =>
  autorizado ? "" : "Se necesita la autorización para inscribir a los menores.";

// Hijo o hija. "repetido": el mismo nombre ya está en otra tarjeta de esta inscripción.
export const validarNombreHijo = (nombres, { repetido }) =>
  nombres.length < 5 ? "Escribe nombres y apellidos."
  : repetido ? "Este hijo o hija está repetido en esta inscripción."
  : "";

// "ed" es la edad elegida en años, o null si no se eligió
export const validarEdad = ed =>
  ed === null ? "Selecciona la edad."
  : Number.isInteger(ed) && ed >= 0 && ed <= EDAD_MAX ? ""
  : "El evento es para niños de 0 a " + EDAD_MAX + " años.";

// Respuestas del servidor que se muestran en un campo
export const MENSAJE_NO_EMPLEADO = "Esta cédula no aparece como colaborador activo de Combuses. Si crees que es un error, comunícate con Gestión Humana.";
export const MENSAJE_YA_INSCRITO = "Ya tienes una inscripción con esta cédula. Si necesitas agregar o corregir a tus hijos, comunícate con Gestión Humana.";
export const MENSAJE_DEMASIADAS_CONSULTAS = "Hiciste muchas consultas seguidas. Espera unos minutos e intenta de nuevo.";
export const MENSAJE_AFORO_LLENO = "El aforo ya se llenó: se completaron los " + AFORO + " cupos del evento entre colaboradores e hijos.";
// Quedan cupos, pero no alcanzan para todos los de esta inscripción (el colaborador cuenta 1 y cada hijo 1)
export const mensajeAforoInsuficiente = (libres, ocupa) =>
  "El aforo ya se llenó: solo " + (libres === 1 ? "queda 1 cupo" : "quedan " + libres + " cupos") + " y tu inscripción ocupa " + ocupa + " (tú y tus hijos).";
