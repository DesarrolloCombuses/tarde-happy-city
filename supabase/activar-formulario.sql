-- Vuelve a encender el formulario público después de supabase/desactivar-formulario.sql.
-- Solo responde dentro del plazo de inscripción (función happy_city_inscripciones_abiertas en la migración).

grant execute on function public.happy_city_buscar_colaborador(text) to anon, authenticated;
grant execute on function public.happy_city_inscribir(jsonb, jsonb) to anon, authenticated;
