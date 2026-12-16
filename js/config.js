// Configuración del evento: fechas, edades y límites en un solo lugar.
// Las mismas reglas se validan en el servidor (supabase/migrations): si cambias algo aquí, cámbialo también allá.
// Los datos del evento (fecha, hora y lugar) están escritos en index.html.

// Plazo de inscripción: domingo 13 al jueves 17 de diciembre de 2026 a las 12:00 del mediodía, hora de Colombia (UTC-5).
// El 16 de diciembre se amplió: antes cerraba el miércoles 16 a las 11:59 p. m.
// El evento es el viernes 18 de diciembre de 2:00 a 5:00 p. m.
export const PLAZO = {
  inicio: new Date("2026-12-13T00:00:00-05:00"),
  cierre: new Date("2026-12-17T12:00:00-05:00"),
  textoInicio: "domingo 13 de diciembre de 2026",
  textoCierre: "jueves 17 de diciembre de 2026",
  textoCierreCorto: "jueves 17",      // Aviso del encabezado: "Plazo máximo: jueves 17"
  horaCierre: "12:00 del mediodía",   // Textos: "… a las 12:00 del mediodía"
  horaCierreCorta: "al mediodía",     // Aviso del encabezado el día antes y el día del cierre: "Cierra hoy al mediodía"
};

export const ZONA_HORARIA = "America/Bogota";
export const EDAD_MAX = 15;  // Pueden asistir hijos de 0 a EDAD_MAX años
export const MAX_HIJOS = 10; // Máximo de hijos por colaborador
// Aforo: máximo de personas inscritas entre colaboradores e hijos (cada uno cuenta 1).
// Lo controla el servidor (happy_city_cupos_libres del SQL); aquí se usa para los textos y el panel.
export const AFORO = 120;

export const NOMBRE_CSV = "combuses-happy-city-2026.csv";

// Supabase: Project Settings > API Keys. Va la clave pública (anon o publishable), nunca la secreta (service_role):
// la pública puede estar en el navegador porque los permisos de la base solo le dejan inscribir.
export const SUPABASE_URL = "https://cbplebkmxrkaafqdhiyi.supabase.co";
export const SUPABASE_CLAVE_PUBLICA = "sb_publishable_DZCceNTENY4ViP17-eZrGg_bdMElZ9X";
