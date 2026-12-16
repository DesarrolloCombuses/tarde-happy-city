-- Apaga el formulario público: desde este momento nadie puede buscar colaboradores por cédula ni inscribir.
-- Las inscripciones guardadas no se borran y el panel del equipo sigue funcionando.
-- Ejecútalo en Supabase > SQL Editor si hace falta cerrar antes de tiempo (por ejemplo, si se llenó el cupo).
-- Aunque no lo ejecutes, el formulario se cierra solo al terminar el plazo (jueves 17 de diciembre, 12:00 del mediodía).
-- Para volver a encenderlo: supabase/activar-formulario.sql

revoke execute on function public.happy_city_buscar_colaborador(text) from anon, authenticated;
revoke execute on function public.happy_city_inscribir(jsonb, jsonb) from anon, authenticated;
