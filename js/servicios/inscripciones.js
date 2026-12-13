import { obtenerCliente, configurado, MENSAJE_SIN_CONFIGURAR } from "./supabase.js";

// Única puerta a los datos. Las inscripciones viven en Supabase (tablas happy_city_colaboradores y happy_city_hijos);
// el resto de la app trabaja con esta forma:
// { id, colaborador, cargo, ccColaborador, celular, fechaInscripcion,
//   hijos: [{ id, nombres, edad, asistencia, asistenciaEn, asistenciaPor }] }
// asistencia: "asistio", "no_asistio" o null (pendiente)

const MENSAJE_CONEXION = "No se pudo guardar la inscripción. Revisa tu conexión a internet e intenta de nuevo.";
const PAGINA = 500;

// Público. Busca un colaborador ACTIVO por cédula: { ok: true, nombre, cargo } o { ok: false, codigo }
export async function buscarColaborador(cedula){
  if (!configurado) return { ok: false, codigo: "sin_configurar", mensaje: MENSAJE_SIN_CONFIGURAR };
  try {
    const supabase = await obtenerCliente();
    const { data, error } = await supabase.rpc("happy_city_buscar_colaborador", { p_cedula: cedula });
    if (error || !data) return { ok: false, codigo: "error" };
    return data;
  } catch(e){
    return { ok: false, codigo: "error" };
  }
}

// Público. Devuelve { ok: true } o { ok: false, codigo, mensaje? } (ver happy_city_inscribir en supabase/migrations)
// El nombre y el cargo no se envían: el servidor los toma de employees con la cédula.
export async function inscribir(familia){
  if (!configurado) return { ok: false, codigo: "sin_configurar", mensaje: MENSAJE_SIN_CONFIGURAR };
  try {
    const supabase = await obtenerCliente();
    const { data, error } = await supabase.rpc("happy_city_inscribir", {
      p_colaborador: { cedula: familia.ccColaborador, celular: familia.celular, declara: familia.declara, autoriza: familia.autoriza },
      p_hijos: familia.hijos.map(h => ({ nombres: h.nombres, edad: h.edad }))
    });
    if (error || !data) return { ok: false, codigo: "error", mensaje: MENSAJE_CONEXION };
    return data;
  } catch(e){
    return { ok: false, codigo: "error", mensaje: MENSAJE_CONEXION };
  }
}

// Panel del equipo (requiere sesión de administrador). Lanzan error si algo falla.
export async function listarFamilias(){
  const supabase = await obtenerCliente();
  const familias = [];
  for (let desde = 0; ; desde += PAGINA){
    const { data, error } = await supabase.from("happy_city_colaboradores")
      .select("id, nombre, cargo, cedula, celular, creado_en, happy_city_hijos(id, orden, nombres, edad, asistencia, asistencia_en, asistencia_por)")
      .order("creado_en").order("id")
      .order("orden", { referencedTable: "happy_city_hijos" })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    familias.push(...data.map(aFamilia));
    if (data.length < PAGINA) return familias;
  }
}

// Panel: avisa cuando alguien se inscribe, se elimina una inscripción o se marca una asistencia
// (Supabase Realtime; respeta los permisos). alEstado recibe "SUBSCRIBED", "CHANNEL_ERROR", "TIMED_OUT" o "CLOSED".
// Devuelve una función para dejar de escuchar.
export async function escucharInscripciones(alCambiar, alEstado){
  const supabase = await obtenerCliente();
  const canal = supabase.channel("panel-happy-city")
    .on("postgres_changes", { event: "*", schema: "public", table: "happy_city_colaboradores" }, () => alCambiar())
    .on("postgres_changes", { event: "*", schema: "public", table: "happy_city_hijos" }, () => alCambiar())
    .subscribe(estado => alEstado(estado));
  return () => supabase.removeChannel(canal);
}

// Panel: marca la asistencia de uno o varios hijos. estado: "asistio", "no_asistio" o null (pendiente).
export async function marcarAsistencia(ids, estado){
  const supabase = await obtenerCliente();
  const { error } = await supabase.rpc("happy_city_marcar_asistencia", { p_hijos: ids, p_estado: estado });
  if (error) throw error;
}

export async function eliminarFamilia(id){
  const supabase = await obtenerCliente();
  const { data, error } = await supabase.from("happy_city_colaboradores").delete().eq("id", id).select("id");
  if (error) throw error;
  if (!data.length) throw new Error("No se eliminó: la inscripción no existe o no tienes permiso.");
}

function aFamilia(fila){
  return {
    id: fila.id,
    colaborador: fila.nombre,
    cargo: fila.cargo,
    ccColaborador: fila.cedula,
    celular: fila.celular,
    fechaInscripcion: fechaSafari(fila.creado_en),
    hijos: fila.happy_city_hijos.map(h => ({
      id: h.id, nombres: h.nombres, edad: h.edad,
      asistencia: h.asistencia, asistenciaEn: h.asistencia_en && fechaSafari(h.asistencia_en), asistenciaPor: h.asistencia_por
    }))
  };
}

// Postgres envía microsegundos; se recortan a milisegundos para que Safari lea la fecha
const fechaSafari = iso => iso.replace(/(\.\d{3})\d+/, "$1");
