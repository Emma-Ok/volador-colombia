-- 0005 · Unificación: la inducción del portal (12 actividades) pasa a la base y se mide por trabajador.
--
-- Un programa (p. ej. "Inducción SG-SST" del Proyecto Cobrasco) tiene secciones y actividades de varios tipos:
--   formato     → descargar, diligenciar y firmar; el trabajador lo marca ("Marcar como firmado").
--   enlace      → recurso externo que el trabajador marca como hecho.
--   video       → curso con seguimiento anti-trampa (progreso_video); se completa solo al alcanzar el mínimo.
--   evaluacion  → evaluación del curso (intentos); se completa sola al aprobar.
--   peligros    → identificación de peligros (GTC 45) del curso; se completa sola al registrarla.
--   asistencia  → registro de asistencia de otra actividad (`config.actividad_origen_id`): sigue a su origen.
-- `depende_de` bloquea una actividad hasta completar otra. El certificado se emite al completar TODAS las
-- obligatorias del programa (`certificados.programa_id`, uno por trabajador y programa), con el mismo snapshot.
--
-- Seguridad igual que 0001–0004: RLS sin políticas, privilegios solo para service_role.

-- ── programas ────────────────────────────────────────────────────────────────────────────────────────────────
create table public.programas (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete restrict,
  nombre     text not null check (btrim(nombre) <> '' and char_length(nombre) <= 120),
  -- Proyecto u obra a la que pertenece (cabecera del panel lateral).
  proyecto   text check (char_length(proyecto) <= 120),
  activo     boolean not null default true,
  created_at timestamptz not null default now()
);
create index programas_empresa_id_idx on public.programas (empresa_id);
-- Un programa activo por empresa (F4: varios programas y vencimientos).
create unique index programas_un_activo_idx on public.programas (empresa_id) where activo;

-- ── secciones ────────────────────────────────────────────────────────────────────────────────────────────────
create table public.secciones (
  id          uuid primary key default gen_random_uuid(),
  programa_id uuid not null references public.programas (id) on delete restrict,
  nombre      text not null check (btrim(nombre) <> '' and char_length(nombre) <= 80),
  descripcion text check (char_length(descripcion) <= 300),
  orden       integer not null check (orden > 0),
  -- También es el índice de la FK `programa_id`.
  unique (programa_id, orden)
);

-- ── actividades ──────────────────────────────────────────────────────────────────────────────────────────────
create table public.actividades (
  id          uuid primary key default gen_random_uuid(),
  seccion_id  uuid not null references public.secciones (id) on delete restrict,
  -- Código del formato (p. ej. SST-FOR-093); null si no tiene.
  codigo      text check (char_length(codigo) <= 40),
  titulo      text not null check (btrim(titulo) <> '' and char_length(titulo) <= 200),
  descripcion text check (char_length(descripcion) <= 600),
  tipo        text not null check (tipo in ('formato', 'video', 'evaluacion', 'peligros', 'asistencia', 'enlace')),
  orden       integer not null check (orden > 0),
  obligatoria boolean not null default true,
  -- formato:    {archivo_url, formato, peso, requiere_firma, modalidad, duracion, nombre_archivo}
  -- asistencia: {actividad_origen_id}
  -- enlace:     {url}
  config      jsonb not null default '{}'::jsonb check (jsonb_typeof(config) = 'object'),
  curso_id    uuid references public.cursos (id) on delete restrict,
  depende_de  uuid references public.actividades (id) on delete restrict,
  -- Los tipos con seguimiento en el servidor necesitan su curso; los demás no lo tienen.
  constraint actividades_curso_segun_tipo check ((tipo in ('video', 'evaluacion', 'peligros')) = (curso_id is not null)),
  constraint actividades_asistencia_con_origen check (tipo <> 'asistencia' or config ? 'actividad_origen_id'),
  constraint actividades_formato_con_archivo check (tipo <> 'formato' or config ? 'archivo_url'),
  constraint actividades_enlace_con_url check (tipo <> 'enlace' or config ? 'url'),
  constraint actividades_no_depende_de_si_misma check (depende_de is distinct from id),
  -- También es el índice de la FK `seccion_id`.
  unique (seccion_id, orden)
);
create index actividades_curso_id_idx on public.actividades (curso_id);
create index actividades_depende_de_idx on public.actividades (depende_de);

-- ── progreso_actividad ───────────────────────────────────────────────────────────────────────────────────────
-- Evidencia del avance: no se borra en cascada con el trabajador ni con la actividad.
create table public.progreso_actividad (
  id            uuid primary key default gen_random_uuid(),
  trabajador_id uuid not null references public.trabajadores (id) on delete restrict,
  actividad_id  uuid not null references public.actividades (id) on delete restrict,
  estado        text not null default 'pendiente' check (estado in ('pendiente', 'en_progreso', 'completada')),
  completada_at timestamptz,
  datos         jsonb not null default '{}'::jsonb check (jsonb_typeof(datos) = 'object'),
  updated_at    timestamptz not null default now(),
  constraint progreso_actividad_completada_con_fecha check ((estado = 'completada') = (completada_at is not null)),
  -- También es el índice de la FK `trabajador_id`.
  unique (trabajador_id, actividad_id)
);
create index progreso_actividad_actividad_id_idx on public.progreso_actividad (actividad_id);

-- ── certificados: uno por trabajador y programa ──────────────────────────────────────────────────────────────
alter table public.certificados
  add column programa_id uuid references public.programas (id) on delete restrict;

-- La unicidad por curso pasa a ser solo de los certificados antiguos (sin programa); los nuevos son únicos por
-- programa. El índice simple de `trabajador_id` cubre la FK (los parciales no sirven para eso).
alter table public.certificados drop constraint certificados_trabajador_id_curso_id_key;
create unique index certificados_trabajador_curso_sin_programa_idx
  on public.certificados (trabajador_id, curso_id) where programa_id is null;
create unique index certificados_trabajador_programa_idx
  on public.certificados (trabajador_id, programa_id) where programa_id is not null;
create index certificados_trabajador_id_idx on public.certificados (trabajador_id);
create index certificados_programa_id_idx on public.certificados (programa_id);

-- Inmutabilidad (reemplaza la de 0004): también protege `programa_id`.
create or replace function public.certificados_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.codigo is distinct from old.codigo
     or new.trabajador_id is distinct from old.trabajador_id
     or new.curso_id is distinct from old.curso_id
     or new.programa_id is distinct from old.programa_id
     or new.intento_id is distinct from old.intento_id
     or new.emitido_at is distinct from old.emitido_at
     or new.datos is distinct from old.datos then
    raise exception 'Un certificado emitido es inmutable (solo cambian pdf_path y la revocación).'
      using errcode = 'check_violation';
  end if;
  if old.revocado and (
       not new.revocado
       or new.revocado_at is distinct from old.revocado_at
       or new.revocado_motivo is distinct from old.revocado_motivo
     ) then
    raise exception 'Un certificado revocado no se puede restablecer ni cambiar su revocación.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.certificados_inmutable() from public, anon, authenticated;

-- ── Panel admin: consultas por programa (reemplazan las de 0004, que eran por curso) ─────────────────────────
drop function public.admin_resumen(uuid, uuid);
drop function public.admin_listar_trabajadores(uuid, uuid, text, text, text, integer, integer);
drop function public.admin_estado_trabajadores(uuid, uuid);

-- Estado de cada trabajador de la empresa en el programa. El "curso principal" es el de la evaluación del
-- programa: de él salen el % del video, los intentos, la identificación de peligros y el puntaje.
create function public.admin_estado_trabajadores(p_empresa_id uuid, p_programa_id uuid)
returns table (
  trabajador_id           uuid,
  cedula                  text,
  nombre                  text,
  cargo                   text,
  tipo                    text,
  actividades_completadas integer,
  actividades_total       integer,
  porcentaje_video        numeric,
  video_completado        boolean,
  intentos_usados         integer,
  mejor_puntaje           integer,
  total_preguntas         integer,
  peligros                boolean,
  certificado_codigo      text,
  certificado_fecha       text,
  certificado_revocado    boolean,
  estado                  text
)
language sql
stable
set search_path = ''
as $$
  with acts as (
    select a.id, a.tipo, a.curso_id, s.orden as seccion_orden, a.orden
    from public.actividades a
    join public.secciones s on s.id = a.seccion_id
    where s.programa_id = p_programa_id
  ),
  principal as (
    select acts.curso_id from acts where acts.tipo = 'evaluacion' order by acts.seccion_orden, acts.orden limit 1
  )
  select
    t.id,
    t.cedula,
    t.nombre,
    t.cargo,
    t.tipo,
    coalesce(pa.completadas, 0)::integer,
    (select count(*) from acts)::integer,
    coalesce(p.porcentaje, 0),
    p.completado_at is not null,
    coalesce(i.usados, 0)::integer,
    i.mejor,
    i.total_mejor,
    ip.id is not null,
    c.codigo,
    c.datos ->> 'fecha',
    coalesce(c.revocado, false),
    case
      when c.id is not null and not c.revocado then 'completado'
      when coalesce(pa.registros, 0) = 0 and coalesce(pv.segundos, 0) = 0 and coalesce(i.todos, 0) = 0
           and ip.id is null and c.id is null
        then 'sin_iniciar'
      else 'en_progreso'
    end
  from public.trabajadores t
  left join lateral (
    select count(*) filter (where x.estado = 'completada') as completadas, count(*) as registros
    from public.progreso_actividad x
    where x.trabajador_id = t.id and x.actividad_id in (select acts.id from acts)
  ) pa on true
  left join public.progreso_video p on p.trabajador_id = t.id and p.curso_id = (select principal.curso_id from principal)
  left join lateral (
    select sum(v.segundos_vistos) as segundos
    from public.progreso_video v
    where v.trabajador_id = t.id and v.curso_id in (select acts.curso_id from acts where acts.curso_id is not null)
  ) pv on true
  left join lateral (
    select
      -- Intentos que cuentan para el límite: cerrados y no archivados.
      count(*) filter (where not x.archivado and x.finalizado_at is not null) as usados,
      count(*) as todos,
      max(x.puntaje) as mejor,
      (array_agg(x.total order by x.puntaje desc nulls last))[1] as total_mejor
    from public.intentos x
    where x.trabajador_id = t.id and x.curso_id = (select principal.curso_id from principal)
  ) i on true
  left join public.identificaciones_peligros ip
    on ip.trabajador_id = t.id and ip.curso_id = (select principal.curso_id from principal)
  left join public.certificados c on c.trabajador_id = t.id and c.programa_id = p_programa_id
  where t.empresa_id = p_empresa_id
$$;

-- Lista filtrada y paginada (`p_limite` null = todas, para exportar). `total` = filas que cumplen el filtro.
create function public.admin_listar_trabajadores(
  p_empresa_id  uuid,
  p_programa_id uuid,
  p_buscar      text default null,
  p_estado      text default null,
  p_tipo        text default null,
  p_limite      integer default null,
  p_offset      integer default 0
)
returns table (
  trabajador_id           uuid,
  cedula                  text,
  nombre                  text,
  cargo                   text,
  tipo                    text,
  actividades_completadas integer,
  actividades_total       integer,
  porcentaje_video        numeric,
  video_completado        boolean,
  intentos_usados         integer,
  mejor_puntaje           integer,
  total_preguntas         integer,
  peligros                boolean,
  certificado_codigo      text,
  certificado_fecha       text,
  certificado_revocado    boolean,
  estado                  text,
  total                   bigint
)
language sql
stable
set search_path = ''
as $$
  select e.*, count(*) over () as total
  from public.admin_estado_trabajadores(p_empresa_id, p_programa_id) e
  where (p_buscar is null or position(lower(p_buscar) in lower(e.nombre)) > 0 or position(p_buscar in e.cedula) > 0)
    and (p_estado is null or e.estado = p_estado)
    and (p_tipo is null or e.tipo = p_tipo)
  order by lower(e.nombre), e.cedula
  limit p_limite
  offset coalesce(p_offset, 0)
$$;

create function public.admin_resumen(p_empresa_id uuid, p_programa_id uuid)
returns table (
  trabajadores           bigint,
  completados            bigint,
  en_progreso            bigint,
  sin_iniciar            bigint,
  certificados_emitidos  bigint,
  certificados_revocados bigint
)
language sql
stable
set search_path = ''
as $$
  select
    count(*),
    count(*) filter (where e.estado = 'completado'),
    count(*) filter (where e.estado = 'en_progreso'),
    count(*) filter (where e.estado = 'sin_iniciar'),
    count(e.certificado_codigo),
    count(*) filter (where e.certificado_revocado)
  from public.admin_estado_trabajadores(p_empresa_id, p_programa_id) e
$$;

-- Supabase da EXECUTE por defecto a anon/authenticated en funciones de `public`: se quita (solo el backend).
revoke execute on function public.admin_estado_trabajadores(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.admin_listar_trabajadores(uuid, uuid, text, text, text, integer, integer) from public, anon, authenticated;
revoke execute on function public.admin_resumen(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_estado_trabajadores(uuid, uuid) to service_role;
grant execute on function public.admin_listar_trabajadores(uuid, uuid, text, text, text, integer, integer) to service_role;
grant execute on function public.admin_resumen(uuid, uuid) to service_role;

-- ── Siembra: la inducción SG-SST del Proyecto Cobrasco (las 12 actividades del portal) ───────────────────────
-- Solo si existe la empresa VOLADOR con su curso (dev: la crea `seed.sql`, que repite este bloque para una base
-- nueva). Idempotente: no hace nada si la empresa ya tiene el programa. Textos, códigos y archivos son los de
-- `frontend/src/modules/sst/data/cobrasco.data.ts`.
do $$
declare
  v_empresa    uuid;
  v_curso      uuid;
  v_politicas  uuid;
  v_peligros_c uuid;
  v_programa   uuid;
  v_formatos   uuid;
  v_capacit    uuid;
  v_evalua     uuid;
  v_video_ind  uuid;
  v_video_pol  uuid;
  v_peligros   uuid;
  v_evaluacion uuid;
  -- Video público de prueba (tráiler de Sintel, W3C): el mismo del curso principal.
  c_video      constant text := 'https://media.w3.org/2010/05/sintel/trailer.mp4';
begin
  select e.id into v_empresa from public.empresas e where e.codigo_acceso = 'VOLADOR';
  if v_empresa is null then return; end if;
  select c.id into v_curso from public.cursos c where c.empresa_id = v_empresa and c.titulo = 'Tu trabajo tiene riesgos.';
  if v_curso is null then return; end if;
  if exists (select 1 from public.programas p where p.empresa_id = v_empresa and p.nombre = 'Inducción SG-SST') then return; end if;

  -- Cursos de solo video (sin evaluación) para las dos socializaciones con seguimiento.
  insert into public.cursos (empresa_id, titulo, subtitulo, video_url, duracion_seg, porcentaje_minimo, activo)
  values (v_empresa, 'Socialización de peligros y controles existentes', null, c_video, 52, 95, true)
  returning id into v_peligros_c;
  insert into public.cursos (empresa_id, titulo, subtitulo, video_url, duracion_seg, porcentaje_minimo, activo)
  values (v_empresa, 'Socialización de políticas', null, c_video, 52, 95, true)
  returning id into v_politicas;

  insert into public.programas (empresa_id, nombre, proyecto)
  values (v_empresa, 'Inducción SG-SST', 'Proyecto Cobrasco')
  returning id into v_programa;

  insert into public.secciones (programa_id, nombre, descripcion, orden)
  values (v_programa, 'Formatos', 'Descarga cada formato, diligéncialo y fírmalo.', 1)
  returning id into v_formatos;
  insert into public.secciones (programa_id, nombre, descripcion, orden)
  values (v_programa, 'Capacitación', 'Mira cada video completo y reporta los peligros de tu trabajo.', 2)
  returning id into v_capacit;
  insert into public.secciones (programa_id, nombre, descripcion, orden)
  values (v_programa, 'Evaluación', 'Responde la evaluación; los registros de asistencia se marcan solos.', 3)
  returning id into v_evalua;

  -- Formatos (descargar, diligenciar y firmar).
  insert into public.actividades (seccion_id, codigo, titulo, tipo, orden, config)
  values
    (v_formatos, 'TH-FOR-011', 'Formato de autorización', 'formato', 1, jsonb_build_object(
      'archivo_url', '/docs/sst/th-for-011-autorizacion-tratamiento-datos-uso-imagen.docx', 'formato', 'docx',
      'peso', 39400, 'requiere_firma', true, 'modalidad', 'download-sign-email', 'duracion', 3,
      'nombre_archivo', 'TH-FOR-011 Formato Autorización para el tratamiento de datos personales y uso de imagen.docx')),
    (v_formatos, 'SST-FOR-093', 'Formato de evaluación', 'formato', 2, jsonb_build_object(
      'archivo_url', '/docs/sst/sst-for-093-evaluacion-induccion-reinduccion.docx', 'formato', 'docx',
      'peso', 479969, 'requiere_firma', true, 'modalidad', 'download-sign-email', 'duracion', 3,
      'nombre_archivo', 'SST-FOR-093 Formato de evaluación de inducción y reinducción SG-SST.docx')),
    (v_formatos, 'SST-FOR-011', 'Matriz de perfil', 'formato', 3, jsonb_build_object(
      'archivo_url', '/docs/sst/sst-for-011-matriz-perfil-sociodemografico.xlsx', 'formato', 'xlsx',
      'peso', 157144, 'requiere_firma', true, 'modalidad', 'download-sign-email', 'duracion', 3,
      'nombre_archivo', 'SST-FOR-011 Matriz de perfil sociodemográfico.xlsx')),
    (v_formatos, 'SST-FOR-057', 'Reporte de condiciones de salud', 'formato', 4, jsonb_build_object(
      'archivo_url', '/docs/sst/sst-for-057-reporte-condiciones-salud.docx', 'formato', 'docx',
      'peso', 44104, 'requiere_firma', true, 'modalidad', 'download-sign-email', 'duracion', 3,
      'nombre_archivo', 'SST-FOR-057 Reporte de condiciones de salud.docx'));

  -- Capacitación: tres videos con seguimiento y el reporte de actos y condiciones inseguras (peligros).
  insert into public.actividades (seccion_id, titulo, descripcion, tipo, orden, curso_id)
  values (v_capacit, 'Inducción y reinducción SG-SST — Volador Colombia SAS',
          'Políticas de seguridad, procedimientos de emergencia y el rol del colaborador dentro del Sistema de Gestión de Seguridad y Salud en el Trabajo.',
          'video', 1, v_curso)
  returning id into v_video_ind;
  insert into public.actividades (seccion_id, titulo, tipo, orden, curso_id)
  values (v_capacit, 'Socialización de peligros y controles existentes', 'video', 2, v_peligros_c);
  insert into public.actividades (seccion_id, titulo, tipo, orden, curso_id)
  values (v_capacit, 'Socialización de políticas', 'video', 3, v_politicas)
  returning id into v_video_pol;

  -- Evaluación (depende del video de inducción) y, después, la identificación de peligros (depende de aprobarla).
  insert into public.actividades (seccion_id, titulo, tipo, orden, curso_id, depende_de)
  values (v_evalua, 'Evaluación de conocimientos SG-SST', 'evaluacion', 1, v_curso, v_video_ind)
  returning id into v_evaluacion;
  insert into public.actividades (seccion_id, titulo, descripcion, tipo, orden, curso_id, depende_de)
  values (v_capacit, 'Reporte de actos y condiciones inseguras',
          'Identifica los peligros de tu frente de trabajo (actos y condiciones inseguras) y cómo controlarlos.',
          'peligros', 4, v_curso, v_evaluacion)
  returning id into v_peligros;

  -- Registros de asistencia: se marcan solos al completar su actividad de origen.
  insert into public.actividades (seccion_id, titulo, tipo, orden, config)
  values
    (v_evalua, 'Registro de asistencia – Inducción general del SG-SST', 'asistencia', 2,
     jsonb_build_object('actividad_origen_id', v_video_ind)),
    (v_evalua, 'Registro de asistencia – Socialización de políticas', 'asistencia', 3,
     jsonb_build_object('actividad_origen_id', v_video_pol)),
    (v_evalua, 'Registro de asistencia – Socialización de actos y condiciones inseguras', 'asistencia', 4,
     jsonb_build_object('actividad_origen_id', v_peligros));
end;
$$;

-- ── Seguridad (igual que 0001–0004) ──────────────────────────────────────────────────────────────────────────
alter table public.programas          enable row level security;
alter table public.secciones          enable row level security;
alter table public.actividades        enable row level security;
alter table public.progreso_actividad enable row level security;

-- Los privilegios por defecto vuelven a dar TRUNCATE/REFERENCES/TRIGGER a las tablas nuevas (ver 0002).
revoke truncate, references, trigger on all tables in schema public from service_role;
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
