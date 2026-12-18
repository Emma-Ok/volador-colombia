-- 0040 · Programa «Inducción de trabajadores y contratistas» (borrador) y su certificado IND-.
--
-- Un programa NUEVO e independiente, con su propia audiencia `induccion` (la tercera, junto a `trabajador` y
-- `contratista`): lo toman las dos clases de persona y tiene su recorrido (`/induccion`) y su certificado. No toca el
-- programa de trabajadores (v3), el de contratistas ni sus certificados.
--
--   1. Audiencia `induccion` en `programas`, `programa_inscripciones` y los enlaces de `avisos_trabajador`.
--      (Reemplaza tres CHECK existentes: solo se amplía la lista de valores permitidos.)
--   2. `programas.intensidad_horas`: horas del certificado, por versión (se copia al abrir un borrador).
--   3. `certificado_consecutivos` + `certificado_emitir_consecutivo()`: el código IND-0001, IND-0002… se emite en la
--      misma transacción que el certificado; si algo falla, el consecutivo no se gasta (sin huecos).
--   4. `programa_asignar_masivo()`: inscribe a quien está vigente (no retirado ni de prueba); idempotente.
--   5. Contenido (solo empresa VOLADOR, solo BORRADOR, nada se publica ni se asigna): video de Stream, curso con su
--      evaluación VACÍA (nota mínima 80, el tope de intentos del motor) y el programa con un módulo
--      (video → evaluación → peligros). El gestor no deja publicarlo con la evaluación sin preguntas.
-- Idempotente. Sin cambios de privilegios: las funciones solo las ejecuta service_role.

-- ── 1. Audiencia `induccion` ─────────────────────────────────────────────────────────────────────────────────
alter table public.programas drop constraint if exists programas_audiencia_check;
alter table public.programas
  add constraint programas_audiencia_check check (audiencia in ('trabajador', 'contratista', 'induccion'));
alter table public.programa_inscripciones drop constraint if exists programa_inscripciones_audiencia_check;
alter table public.programa_inscripciones
  add constraint programa_inscripciones_audiencia_check check (audiencia in ('trabajador', 'contratista', 'induccion'));
alter table public.avisos_trabajador drop constraint if exists avisos_trabajador_enlace_check;
alter table public.avisos_trabajador
  add constraint avisos_trabajador_enlace_check
  check (enlace is null or enlace ~ '^/(sst|contratistas|induccion)(/[A-Za-z0-9/_-]*)?$');

-- ── 2. Intensidad horaria por versión ────────────────────────────────────────────────────────────────────────
alter table public.programas add column if not exists intensidad_horas integer;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'programas_intensidad_horas_check' and conrelid = 'public.programas'::regclass) then
    alter table public.programas add constraint programas_intensidad_horas_check check (intensidad_horas is null or intensidad_horas between 1 and 24);
  end if;
end $$;

-- Misma función de la 0017 con `intensidad_horas` copiada al borrador.
create or replace function public.contenido_borrador_programa(p_empresa_id uuid, p_audiencia text, p_admin_id uuid)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_borrador    uuid;
  v_base        public.programas%rowtype;
  v_nuevo       uuid;
  v_secciones   jsonb := '{}'::jsonb;
  v_actividades jsonb := '{}'::jsonb;
  r             record;
begin
  select id into v_borrador
  from public.programas
  where empresa_id = p_empresa_id and audiencia = p_audiencia and estado = 'borrador';
  if v_borrador is not null then return v_borrador; end if;

  select * into v_base
  from public.programas
  where empresa_id = p_empresa_id and audiencia = p_audiencia
  order by (estado = 'publicado') desc, version desc
  limit 1;
  if v_base.id is null then
    raise exception 'contenido: la empresa no tiene programa para esa audiencia' using errcode = 'P0002';
  end if;

  insert into public.programas (empresa_id, audiencia, nombre, proyecto, estado, version, basado_en, creado_por, intensidad_horas)
  values (
    p_empresa_id, p_audiencia, v_base.nombre, v_base.proyecto, 'borrador',
    (select max(p.version) from public.programas p where p.empresa_id = p_empresa_id and p.audiencia = p_audiencia) + 1,
    v_base.id, p_admin_id, v_base.intensidad_horas
  )
  returning id into v_nuevo;

  for r in select s.id from public.secciones s where s.programa_id = v_base.id loop
    v_secciones := v_secciones || jsonb_build_object(r.id::text, gen_random_uuid());
  end loop;
  insert into public.secciones (id, programa_id, nombre, descripcion, orden)
  select (v_secciones ->> s.id::text)::uuid, v_nuevo, s.nombre, s.descripcion, s.orden
  from public.secciones s
  where s.programa_id = v_base.id;

  for r in
    select a.id from public.actividades a join public.secciones s on s.id = a.seccion_id where s.programa_id = v_base.id
  loop
    v_actividades := v_actividades || jsonb_build_object(r.id::text, gen_random_uuid());
  end loop;
  insert into public.actividades (id, seccion_id, codigo, titulo, descripcion, tipo, orden, obligatoria, config,
                                  curso_id, depende_de, formato_id, clave, formulario_asistencia)
  select
    (v_actividades ->> a.id::text)::uuid,
    (v_secciones ->> a.seccion_id::text)::uuid,
    a.codigo, a.titulo, a.descripcion, a.tipo, a.orden, a.obligatoria,
    case
      when a.tipo = 'asistencia' and v_actividades ? (a.config ->> 'actividad_origen_id')
        then jsonb_set(a.config, '{actividad_origen_id}', v_actividades -> (a.config ->> 'actividad_origen_id'))
      else a.config
    end,
    a.curso_id,
    (v_actividades ->> a.depende_de::text)::uuid,
    a.formato_id,
    a.clave,
    a.formulario_asistencia
  from public.actividades a
  join public.secciones s on s.id = a.seccion_id
  where s.programa_id = v_base.id;
  return v_nuevo;
exception
  when unique_violation then
    select id into v_borrador
    from public.programas
    where empresa_id = p_empresa_id and audiencia = p_audiencia and estado = 'borrador';
    return v_borrador;
end;
$$;

-- ── 3. Consecutivo IND- sin huecos ───────────────────────────────────────────────────────────────────────────
create table if not exists public.certificado_consecutivos (
  prefijo text primary key check (prefijo ~ '^[A-Z]{2,5}$'),
  ultimo  integer not null default 0 check (ultimo >= 0)
);
alter table public.certificado_consecutivos enable row level security;
revoke all on public.certificado_consecutivos from anon, authenticated;
grant select, insert, update, delete on public.certificado_consecutivos to service_role;

-- Emite el certificado con el siguiente código del prefijo. La fila del contador se bloquea hasta el final de la
-- transacción: dos emisiones a la vez se turnan y un fallo deshace también el incremento. Si la persona ya tiene
-- certificado de ese programa y ciclo, lo devuelve sin gastar un número.
create or replace function public.certificado_emitir_consecutivo(
  p_prefijo     text,
  p_trabajador  uuid,
  p_curso       uuid,
  p_programa    uuid,
  p_intento     uuid,
  p_emitido_at  timestamptz,
  p_vence_el    date,
  p_datos       jsonb
)
returns table (id uuid, creado boolean)
language plpgsql
set search_path = ''
as $$
declare
  v_ciclo  integer;
  v_ultimo integer;
  v_id     uuid;
begin
  select t.ciclo into v_ciclo from public.trabajadores t where t.id = p_trabajador;
  if v_ciclo is null then raise exception 'certificado: la persona no existe' using errcode = 'P0002'; end if;

  insert into public.certificado_consecutivos (prefijo, ultimo) values (p_prefijo, 0) on conflict do nothing;
  select c.ultimo into v_ultimo from public.certificado_consecutivos c where c.prefijo = p_prefijo for update;

  select c.id into v_id from public.certificados c
  where c.trabajador_id = p_trabajador and c.programa_id = p_programa and c.ciclo = v_ciclo and c.archivado_at is null;
  if v_id is not null then
    return query select v_id, false;
    return;
  end if;

  insert into public.certificados (codigo, trabajador_id, curso_id, programa_id, intento_id, ciclo, emitido_at, vence_el, datos)
  values (p_prefijo || '-' || lpad((v_ultimo + 1)::text, 4, '0'), p_trabajador, p_curso, p_programa, p_intento, v_ciclo,
          p_emitido_at, p_vence_el, p_datos)
  returning certificados.id into v_id;
  update public.certificado_consecutivos set ultimo = v_ultimo + 1 where prefijo = p_prefijo;
  return query select v_id, true;
end;
$$;

-- ── 4. Asignación masiva ─────────────────────────────────────────────────────────────────────────────────────
-- Inscribe en la versión publicada a quien está vigente (activo y no de prueba). Devuelve cuántas inscripciones nuevas
-- hizo; quien ya la tiene (en cualquier versión de su ciclo) no se duplica.
create or replace function public.programa_asignar_masivo(p_empresa_id uuid, p_programa_id uuid)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_nuevas integer;
begin
  if not exists (
    select 1 from public.programas p
    where p.id = p_programa_id and p.empresa_id = p_empresa_id and p.audiencia = 'induccion' and p.estado = 'publicado'
  ) then
    raise exception 'programa: no es el programa de inducción publicado de la empresa' using errcode = 'P0002';
  end if;
  with nuevas as (
    insert into public.programa_inscripciones (trabajador_id, audiencia, ciclo, programa_id)
    select t.id, 'induccion', t.ciclo, p_programa_id
    from public.trabajadores t
    where t.empresa_id = p_empresa_id and t.vigente
    on conflict (trabajador_id, audiencia, ciclo) do nothing
    returning 1
  )
  select count(*)::integer into v_nuevas from nuevas;
  return v_nuevas;
end;
$$;

revoke all on function public.certificado_emitir_consecutivo(text, uuid, uuid, uuid, uuid, timestamptz, date, jsonb) from public, anon, authenticated;
revoke all on function public.programa_asignar_masivo(uuid, uuid) from public, anon, authenticated;
grant execute on function public.certificado_emitir_consecutivo(text, uuid, uuid, uuid, uuid, timestamptz, date, jsonb) to service_role;
grant execute on function public.programa_asignar_masivo(uuid, uuid) to service_role;

-- ── 5. Contenido en borrador ─────────────────────────────────────────────────────────────────────────────────
do $$
declare
  c_titulo      constant text    := 'Tu trabajo tiene riesgos.';
  c_subtitulo   constant text    := 'Tu voz puede evitar el próximo accidente.';
  c_stream_uid  constant text    := 'ff5f2c0d251b81dff2468a44d36d9e90';
  c_duracion    constant integer := 979;
  c_nombre      constant text    := 'Inducción de trabajadores y contratistas';
  v_empresa     uuid;
  v_proyecto    text;
  v_video       uuid;
  v_curso       uuid;
  v_version     uuid;
  v_programa    uuid;
  v_seccion     uuid;
begin
  select id into v_empresa from public.empresas where codigo_acceso = 'VOLADOR';
  if v_empresa is null then return; end if;
  -- Ya hay una versión (borrador, publicada o archivada): no se vuelve a crear ni se toca.
  if exists (select 1 from public.programas where empresa_id = v_empresa and audiencia = 'induccion') then return; end if;

  select p.proyecto into v_proyecto from public.programas p
  where p.empresa_id = v_empresa and p.audiencia = 'trabajador' and p.estado = 'publicado';

  insert into public.videos (empresa_id, titulo, stream_uid, estado, duracion_seg, porcentaje_minimo, origen)
  values (v_empresa, c_titulo, c_stream_uid, 'listo', c_duracion, 95, 'manual')
  on conflict (empresa_id, stream_uid) do nothing;
  select v.id into v_video from public.videos v where v.empresa_id = v_empresa and v.stream_uid = c_stream_uid;

  select c.id into v_curso from public.cursos c where c.empresa_id = v_empresa and c.video_id = v_video;
  if v_curso is null then
    insert into public.cursos (empresa_id, titulo, subtitulo, video_url, duracion_seg, porcentaje_minimo, activo, requiere_peligros, video_id)
    values (v_empresa, c_titulo, c_subtitulo, null, c_duracion, 95, true, true, v_video)
    returning id into v_curso;
  end if;

  -- Evaluación vacía: el contenido llega aparte. No se publica (el gestor exige preguntas).
  if not exists (select 1 from public.evaluacion_versiones v where v.curso_id = v_curso) then
    v_version := public.contenido_borrador_evaluacion(v_curso, null);
    update public.evaluacion_versiones
    set nota_minima = 80, modo_nota = 'puntaje', max_intentos = 20, updated_at = now()
    where id = v_version;
  end if;

  insert into public.programas (empresa_id, audiencia, nombre, proyecto, estado, version, intensidad_horas)
  values (v_empresa, 'induccion', c_nombre, v_proyecto, 'borrador', 1, 1)
  returning id into v_programa;
  insert into public.secciones (programa_id, nombre, descripcion, orden)
  values (v_programa, 'Inducción', 'Video, evaluación e identificación de peligros. La asistencia se registra sola.', 1)
  returning id into v_seccion;
  insert into public.actividades (seccion_id, titulo, descripcion, tipo, orden, obligatoria, curso_id, config)
  values (v_seccion, c_titulo, c_subtitulo, 'modulo', 1, true, v_curso, jsonb_build_object('evaluacion', true, 'peligros', true));
end $$;
