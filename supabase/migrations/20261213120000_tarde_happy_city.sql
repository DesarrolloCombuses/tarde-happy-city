-- Tarde de diversión en Happy City – Combuses
-- Viernes 18 de diciembre de 2026, de 2:00 a 5:00 p. m., en Happy City (centro comercial Viva Envigado).
-- Exclusivo para los hijos e hijas de los colaboradores (el colaborador lo declara al inscribirlos).
--
-- Crea tablas NUEVAS: happy_city_colaboradores y happy_city_hijos.
-- NO modifica las tablas de Halloween (acudientes, ninos): sus datos quedan guardados como están.
-- NO modifica public.employees.
-- Comparte con la app de Halloween el equipo del panel (tabla administradores) y el límite de consultas:
-- quien ya entraba al panel de Halloween entra también a este.
--
-- Seguridad:
--   * El público (rol anon) NO puede leer ni escribir las tablas. Solo puede llamar a:
--       - public.happy_city_buscar_colaborador(cedula): devuelve nombre y cargo de un colaborador ACTIVO, nada más.
--       - public.happy_city_inscribir(...): valida todo en el servidor y guarda la inscripción completa o nada.
--     Ambas tienen límite de consultas por conexión para que nadie pueda sacar la lista de empleados probando cédulas.
--   * Solo las personas registradas en public.administradores pueden ver, eliminar y marcar asistencia.
--
-- Se puede ejecutar más de una vez sin perder datos.

-- 1. Piezas compartidas con Halloween ---------------------------------------------
-- Si ya se ejecutó el SQL de Halloween en este proyecto, esto no cambia nada (son las mismas definiciones).
-- Si es un proyecto nuevo, las crea.

-- Personas del equipo con acceso al panel (admin.html)
create table if not exists public.administradores (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  email      text not null,
  creado_en  timestamptz not null default now()
);

-- Registro de consultas públicas por conexión, para el límite de consultas (se limpia solo)
create table if not exists public.consultas_publicas (
  id         bigint generated always as identity primary key,
  ip         text not null,
  creado_en  timestamptz not null default now()
);
create index if not exists consultas_publicas_ip_idx on public.consultas_publicas (ip, creado_en);

alter table public.administradores enable row level security;
alter table public.consultas_publicas enable row level security;
revoke all on public.administradores, public.consultas_publicas from anon, authenticated;
grant select on public.administradores to authenticated;

drop policy if exists "cada admin ve su registro" on public.administradores;
create policy "cada admin ve su registro" on public.administradores
  for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.es_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.administradores where user_id = auth.uid());
$$;
revoke execute on function public.es_admin() from public, anon;
grant execute on function public.es_admin() to authenticated;

-- Máximo 40 consultas por conexión cada 10 minutos. La IP la pone el proxy de Supabase en los encabezados.
create or replace function public.consulta_permitida()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_maximo   constant int := 40;
  v_headers  jsonb := nullif(current_setting('request.headers', true), '')::jsonb;
  v_ip       text := nullif(btrim(coalesce(v_headers->>'cf-connecting-ip', split_part(v_headers->>'x-forwarded-for', ',', 1))), '');
begin
  if v_ip is null then
    return true;
  end if;
  delete from public.consultas_publicas where creado_en < now() - interval '1 hour';
  if (select count(*) from public.consultas_publicas where ip = v_ip and creado_en > now() - interval '10 minutes') >= c_maximo then
    return false;
  end if;
  insert into public.consultas_publicas (ip) values (v_ip);
  return true;
end;
$$;
revoke execute on function public.consulta_permitida() from public, anon, authenticated;

-- Empleado ACTIVO con esa cédula (la cédula de employees se compara solo por sus dígitos)
create or replace function public.empleado_activo(p_cedula text)
returns table (id uuid, nombre text, cargo text)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, btrim(e.nombre), nullif(btrim(e.cargo), '')
  from public.employees e
  where e.activo and regexp_replace(e.cedula, '[^0-9]', '', 'g') = p_cedula
  order by e.created_at desc
  limit 1;
$$;
revoke execute on function public.empleado_activo(text) from public, anon, authenticated;

-- 2. Tablas del evento ------------------------------------------------------------

-- El colaborador que inscribe a sus hijos (una sola inscripción por cédula)
create table if not exists public.happy_city_colaboradores (
  id              uuid primary key default gen_random_uuid(),
  empleado_id     uuid,  -- public.employees.id (sin llave foránea, para no afectar las otras apps que usan employees)
  nombre          text not null check (btrim(nombre) <> ''),  -- nombre oficial tomado de employees
  cargo           text,
  cedula          text not null check (cedula ~ '^[0-9]{6,10}$'),
  celular         text not null check (celular ~ '^3[0-9]{9}$'),
  declara_hijos   boolean not null check (declara_hijos),   -- declara que los niños inscritos son sus hijos
  autoriza_datos  boolean not null check (autoriza_datos),  -- Ley 1581 de 2012; la fecha queda en creado_en
  creado_en       timestamptz not null default now(),
  constraint happy_city_colaboradores_cedula_key unique (cedula)
);

-- Cada hijo o hija inscrito, con su asistencia al evento (vacía = pendiente)
create table if not exists public.happy_city_hijos (
  id              uuid primary key default gen_random_uuid(),
  colaborador_id  uuid not null references public.happy_city_colaboradores(id) on delete cascade,
  orden           smallint not null,  -- posición en el formulario (1, 2, 3…)
  nombres         text not null check (char_length(nombres) between 5 and 80),
  edad            smallint not null,  -- años cumplidos, según el colaborador (rango en la restricción de abajo)
  asistencia      text check (asistencia in ('asistio', 'no_asistio')),
  asistencia_en   timestamptz,        -- cuándo se marcó
  asistencia_por  text,               -- correo de quien la marcó
  creado_en       timestamptz not null default now()
);
create index if not exists happy_city_hijos_colaborador_id_idx on public.happy_city_hijos (colaborador_id);

-- Edades permitidas: deben coincidir con EDAD_MAX de js/config.js y c_edad_max de happy_city_inscribir.
-- Se vuelve a crear en cada ejecución, para poder cambiar la edad máxima y ejecutar el SQL otra vez.
alter table public.happy_city_hijos drop constraint if exists happy_city_hijos_edad_check;
alter table public.happy_city_hijos add constraint happy_city_hijos_edad_check check (edad between 0 and 15);

-- 3. Permisos -----------------------------------------------------------------------

alter table public.happy_city_colaboradores enable row level security;
alter table public.happy_city_hijos enable row level security;

revoke all on public.happy_city_colaboradores, public.happy_city_hijos from anon, authenticated;
grant select, delete on public.happy_city_colaboradores, public.happy_city_hijos to authenticated;

drop policy if exists "admins leen colaboradores" on public.happy_city_colaboradores;
create policy "admins leen colaboradores" on public.happy_city_colaboradores
  for select to authenticated using ((select public.es_admin()));

drop policy if exists "admins eliminan colaboradores" on public.happy_city_colaboradores;
create policy "admins eliminan colaboradores" on public.happy_city_colaboradores
  for delete to authenticated using ((select public.es_admin()));

drop policy if exists "admins leen hijos" on public.happy_city_hijos;
create policy "admins leen hijos" on public.happy_city_hijos
  for select to authenticated using ((select public.es_admin()));

drop policy if exists "admins eliminan hijos" on public.happy_city_hijos;
create policy "admins eliminan hijos" on public.happy_city_hijos
  for delete to authenticated using ((select public.es_admin()));

-- 4. Plazo de inscripción (el público no la puede llamar) ---------------------------
-- Debe coincidir con PLAZO de js/config.js. Hora de Colombia (-05).
-- El 16 de diciembre se amplió hasta el jueves 17 a las 12:00 del mediodía (antes: miércoles 16, 11:59 p. m.).
create or replace function public.happy_city_inscripciones_abiertas()
returns boolean
language sql
stable
set search_path = ''
as $$
  select now() between '2026-12-13 00:00:00-05'::timestamptz and '2026-12-17 12:00:00-05'::timestamptz;
$$;
revoke execute on function public.happy_city_inscripciones_abiertas() from public, anon, authenticated;

-- Aforo del evento: máximo 120 personas inscritas entre colaboradores e hijos (cada colaborador cuenta 1 y cada hijo 1).
-- Debe coincidir con AFORO de js/config.js. Devuelve los cupos que quedan (el público no la puede llamar).
-- Si el equipo elimina una inscripción desde el panel, sus cupos quedan libres otra vez.
create or replace function public.happy_city_cupos_libres()
returns int
language sql
stable
set search_path = ''
as $$
  select 120 - (select count(*) from public.happy_city_colaboradores)::int - (select count(*) from public.happy_city_hijos)::int;
$$;
revoke execute on function public.happy_city_cupos_libres() from public, anon, authenticated;

-- 5. Funciones públicas ------------------------------------------------------------
-- Responden { ok: true, ... } o { ok: false, codigo, ... } con codigo:
--   fuera_de_plazo | demasiadas_consultas | no_es_empleado | ya_inscrito | datos_invalidos (con "mensaje")
--   aforo_lleno (con "libres": cupos que quedan, y al inscribir "ocupa": cupos que necesitaba la inscripción)

-- Al escribir la cédula en el formulario: { ok: true, nombre, cargo }
create or replace function public.happy_city_buscar_colaborador(p_cedula text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cedula    text := btrim(coalesce(p_cedula, ''));
  v_empleado  record;
  v_libres    int;
begin
  if not public.happy_city_inscripciones_abiertas() then
    return jsonb_build_object('ok', false, 'codigo', 'fuera_de_plazo');
  end if;
  if v_cedula !~ '^[0-9]{6,10}$' then
    return jsonb_build_object('ok', false, 'codigo', 'datos_invalidos', 'mensaje', 'Escribe una cédula de 6 a 10 dígitos.');
  end if;
  if not public.consulta_permitida() then
    return jsonb_build_object('ok', false, 'codigo', 'demasiadas_consultas');
  end if;

  select * into v_empleado from public.empleado_activo(v_cedula);
  if not found then
    return jsonb_build_object('ok', false, 'codigo', 'no_es_empleado');
  end if;
  if exists (select 1 from public.happy_city_colaboradores where cedula = v_cedula) then
    return jsonb_build_object('ok', false, 'codigo', 'ya_inscrito');
  end if;
  -- Cada inscripción ocupa al menos 2 cupos (el colaborador y un hijo)
  v_libres := public.happy_city_cupos_libres();
  if v_libres < 2 then
    return jsonb_build_object('ok', false, 'codigo', 'aforo_lleno', 'libres', greatest(v_libres, 0));
  end if;
  return jsonb_build_object('ok', true, 'nombre', v_empleado.nombre, 'cargo', v_empleado.cargo);
end;
$$;
revoke execute on function public.happy_city_buscar_colaborador(text) from public;
grant execute on function public.happy_city_buscar_colaborador(text) to anon, authenticated;

-- Guarda al colaborador con sus hijos. El nombre y el cargo se toman de employees, no del navegador.
-- p_colaborador: { cedula, celular, declara, autoriza }   p_hijos: [{ nombres, edad }, …]
-- Responde { ok: true, hijos: N }
create or replace function public.happy_city_inscribir(p_colaborador jsonb, p_hijos jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Reglas del evento: deben coincidir con js/config.js
  c_edad_max   constant int := 15;
  c_max_hijos  constant int := 10;

  v_cedula     text := btrim(coalesce(p_colaborador->>'cedula', ''));
  v_celular    text := btrim(coalesce(p_colaborador->>'celular', ''));
  v_empleado   record;
  v_hijo       jsonb;
  v_n          int := 0;
  v_edad       text;
  v_limpio     text;   -- nombre sin espacios de más: así se guarda
  v_nombre     text;   -- el mismo en minúsculas, para detectar repetidos
  v_nombres    text[] := '{}';
  v_libres     int;
begin
  if not public.happy_city_inscripciones_abiertas() then
    return jsonb_build_object('ok', false, 'codigo', 'fuera_de_plazo');
  end if;

  -- Colaborador
  if v_cedula !~ '^[0-9]{6,10}$' then
    return jsonb_build_object('ok', false, 'codigo', 'datos_invalidos', 'mensaje', 'Escribe una cédula de 6 a 10 dígitos.');
  end if;
  if not public.consulta_permitida() then
    return jsonb_build_object('ok', false, 'codigo', 'demasiadas_consultas');
  end if;
  select * into v_empleado from public.empleado_activo(v_cedula);
  if not found then
    return jsonb_build_object('ok', false, 'codigo', 'no_es_empleado');
  end if;
  if v_celular !~ '^3[0-9]{9}$' then
    return jsonb_build_object('ok', false, 'codigo', 'datos_invalidos', 'mensaje', 'Escribe un celular de 10 dígitos que empiece por 3.');
  end if;
  if (p_colaborador->'declara') is distinct from 'true'::jsonb then
    return jsonb_build_object('ok', false, 'codigo', 'datos_invalidos', 'mensaje', 'Debes declarar que los niños inscritos son tus hijos.');
  end if;
  if (p_colaborador->'autoriza') is distinct from 'true'::jsonb then
    return jsonb_build_object('ok', false, 'codigo', 'datos_invalidos', 'mensaje', 'Se necesita la autorización para inscribir a los menores.');
  end if;
  if jsonb_typeof(p_hijos) is distinct from 'array' or jsonb_array_length(p_hijos) not between 1 and c_max_hijos then
    return jsonb_build_object('ok', false, 'codigo', 'datos_invalidos', 'mensaje', 'Inscribe entre 1 y ' || c_max_hijos || ' hijos.');
  end if;
  if exists (select 1 from public.happy_city_colaboradores where cedula = v_cedula) then
    return jsonb_build_object('ok', false, 'codigo', 'ya_inscrito');
  end if;

  -- Hijos: se validan todos antes de guardar
  for v_hijo in select value from jsonb_array_elements(p_hijos) loop
    v_n := v_n + 1;
    v_limpio := case when jsonb_typeof(v_hijo) = 'object'
                     then regexp_replace(btrim(coalesce(v_hijo->>'nombres', '')), '\s+', ' ', 'g') else '' end;
    if char_length(v_limpio) not between 5 and 80 then
      return jsonb_build_object('ok', false, 'codigo', 'datos_invalidos', 'mensaje', 'Hijo o hija ' || v_n || ': escribe nombres y apellidos.');
    end if;

    v_nombre := lower(v_limpio);
    if v_nombre = any(v_nombres) then
      return jsonb_build_object('ok', false, 'codigo', 'datos_invalidos', 'mensaje', 'Hijo o hija ' || v_n || ': está repetido en esta inscripción.');
    end if;
    v_nombres := v_nombres || v_nombre;

    v_edad := v_hijo->>'edad';
    if coalesce(v_edad, '') !~ '^[0-9]{1,2}$' or v_edad::int > c_edad_max then
      return jsonb_build_object('ok', false, 'codigo', 'datos_invalidos', 'mensaje', 'Hijo o hija ' || v_n || ': selecciona una edad de 0 a ' || c_edad_max || ' años.');
    end if;
  end loop;

  -- Aforo: el candado hace que las inscripciones que llegan al mismo tiempo se revisen una por una,
  -- para que entre todas no pasen del límite. Se suelta solo al terminar.
  perform pg_advisory_xact_lock(hashtext('happy_city_aforo'));
  v_libres := public.happy_city_cupos_libres();
  if v_libres < 1 + v_n then
    return jsonb_build_object('ok', false, 'codigo', 'aforo_lleno', 'libres', greatest(v_libres, 0), 'ocupa', 1 + v_n);
  end if;

  -- Guardar colaborador e hijos juntos
  begin
    with nuevo as (
      insert into public.happy_city_colaboradores (empleado_id, nombre, cargo, cedula, celular, declara_hijos, autoriza_datos)
      values (v_empleado.id, v_empleado.nombre, v_empleado.cargo, v_cedula, v_celular, true, true)
      returning id
    )
    insert into public.happy_city_hijos (colaborador_id, orden, nombres, edad)
    select nuevo.id,
           e.orden,
           regexp_replace(btrim(e.valor->>'nombres'), '\s+', ' ', 'g'),
           (e.valor->>'edad')::smallint
    from nuevo, jsonb_array_elements(p_hijos) with ordinality as e(valor, orden);
  exception when unique_violation then
    -- La misma cédula se inscribió al mismo tiempo desde otro celular
    return jsonb_build_object('ok', false, 'codigo', 'ya_inscrito');
  end;

  return jsonb_build_object('ok', true, 'hijos', v_n);
end;
$$;
revoke execute on function public.happy_city_inscribir(jsonb, jsonb) from public;
grant execute on function public.happy_city_inscribir(jsonb, jsonb) to anon, authenticated;

-- 6. Asistencia al evento (solo administradores) -----------------------------------
-- p_hijos: ids de los hijos (uno, o todos los de un colaborador). p_estado: 'asistio', 'no_asistio' o null (pendiente).
-- Devuelve cuántos se marcaron. El público no la puede llamar.
create or replace function public.happy_city_marcar_asistencia(p_hijos uuid[], p_estado text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quien  text;
  v_total  int;
begin
  if not public.es_admin() then
    raise exception 'Solo el equipo puede marcar la asistencia.' using errcode = '42501';
  end if;
  if p_estado is not null and p_estado not in ('asistio', 'no_asistio') then
    raise exception 'Estado de asistencia inválido: %', p_estado using errcode = '22023';
  end if;

  select email into v_quien from public.administradores where user_id = auth.uid();
  update public.happy_city_hijos
     set asistencia     = p_estado,
         asistencia_en  = case when p_estado is null then null else now() end,
         asistencia_por = case when p_estado is null then null else v_quien end
   where id = any(p_hijos);
  get diagnostics v_total = row_count;
  return v_total;
end;
$$;
revoke execute on function public.happy_city_marcar_asistencia(uuid[], text) from public, anon;
grant execute on function public.happy_city_marcar_asistencia(uuid[], text) to authenticated;

-- 7. Tiempo real: el panel se actualiza solo (solo reciben los cambios quienes pueden leerlos: administradores)
do $$
declare
  v_tabla text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_tabla in array array['happy_city_colaboradores', 'happy_city_hijos'] loop
      if not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_tabla) then
        execute format('alter publication supabase_realtime add table public.%I', v_tabla);
      end if;
    end loop;
  end if;
end $$;

-- Que la API de Supabase vea las tablas y funciones nuevas sin esperar
notify pgrst, 'reload schema';

-- 8. Dar acceso al panel a una persona del equipo ---------------------------------
-- Quien ya tenía acceso al panel de Halloween ya lo tiene a este. Para agregar a alguien más:
-- a) Supabase > Authentication > Users > Add user > Create new user (correo + contraseña, "Auto Confirm User").
-- b) Ejecuta en el SQL Editor, cambiando el correo:
--      insert into public.administradores (user_id, email)
--      select id, email from auth.users where email = 'persona@combuses.com'
--      on conflict (user_id) do nothing;

-- Comprobación: empleados activos que pueden consultar las funciones (si sale 0, avisa), inscritos y personas del panel
select (select count(*) from public.employees where activo)          as empleados_activos_visibles,
       (select count(*) from public.happy_city_colaboradores)        as colaboradores_inscritos,
       (select count(*) from public.happy_city_hijos)                as hijos_inscritos,
       (select count(*) from public.administradores)                 as personas_del_panel;
