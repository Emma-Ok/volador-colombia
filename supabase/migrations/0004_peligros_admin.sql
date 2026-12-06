-- 0004 · Fase 3: (A) identificación de peligros (paso 3, GTC 45) y (B) panel admin del responsable SST.
--
-- A. El trabajador, tras aprobar la evaluación, registra su área, su actividad y los peligros que percibe (del
--    catálogo GTC 45) con nivel percibido y control sugerido. Si el curso lo requiere (`requiere_peligros`), el
--    certificado se emite al guardar la identificación (y no al aprobar).
-- B. Administradores por empresa con login por código al correo (Supabase Auth, desde el backend), sesiones propias
--    (cookie `sst_admin`, solo el SHA-256 del token en la base), límite de solicitudes y bitácora de acciones.
--
-- Seguridad igual que 0001–0003: RLS sin políticas, privilegios solo para service_role. Las funciones de consulta
-- del panel son SECURITY INVOKER, con search_path vacío y EXECUTE solo para service_role.

-- ── A1. Catálogo de peligros (GTC 45) ────────────────────────────────────────────────────────────────────────
create table public.peligros_catalogo (
  id        uuid primary key default gen_random_uuid(),
  categoria text not null check (categoria in (
    'Biológico', 'Físico', 'Químico', 'Psicosocial', 'Biomecánico', 'Condiciones de seguridad', 'Fenómenos naturales'
  )),
  nombre    text not null check (btrim(nombre) <> ''),
  orden     integer,
  -- Desactivar en lugar de borrar conserva las identificaciones que ya lo usaron.
  activo    boolean not null default true,
  unique (categoria, nombre)
);

-- ── A2. Identificación de peligros del trabajador (una por curso) ────────────────────────────────────────────
-- Evidencia de la capacitación: no se borra en cascada con el trabajador ni con el curso.
create table public.identificaciones_peligros (
  id            uuid primary key default gen_random_uuid(),
  trabajador_id uuid not null references public.trabajadores (id) on delete restrict,
  curso_id      uuid not null references public.cursos (id) on delete restrict,
  area          text not null check (btrim(area) <> '' and char_length(area) <= 120),
  actividad     text not null check (btrim(actividad) <> '' and char_length(actividad) <= 160),
  observaciones text check (char_length(observaciones) <= 1000),
  created_at    timestamptz not null default now(),
  -- Se registra una sola vez (también es el índice de la FK `trabajador_id`).
  unique (trabajador_id, curso_id)
);
create index identificaciones_peligros_curso_id_idx on public.identificaciones_peligros (curso_id);

create table public.identificacion_items (
  id                uuid primary key default gen_random_uuid(),
  identificacion_id uuid not null references public.identificaciones_peligros (id) on delete cascade,
  peligro_id        uuid not null references public.peligros_catalogo (id) on delete restrict,
  descripcion       text check (char_length(descripcion) <= 300),
  nivel_percibido   text not null check (nivel_percibido in ('bajo', 'medio', 'alto')),
  control_sugerido  text check (char_length(control_sugerido) <= 300),
  -- Cada peligro una vez por identificación (también es el índice de la FK `identificacion_id`).
  unique (identificacion_id, peligro_id)
);
create index identificacion_items_peligro_id_idx on public.identificacion_items (peligro_id);

-- ── A3. Revocación de certificados con fecha y motivo ────────────────────────────────────────────────────────
alter table public.certificados
  add column revocado_at     timestamptz,
  add column revocado_motivo text check (char_length(revocado_motivo) <= 500),
  add constraint certificados_revocacion_completa check (
    (not revocado and revocado_at is null and revocado_motivo is null)
    or (revocado and revocado_at is not null and btrim(coalesce(revocado_motivo, '')) <> '')
  );

-- Inmutabilidad (reemplaza la de 0003): además, una revocación no se deshace ni se reescribe.
create or replace function public.certificados_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.codigo is distinct from old.codigo
     or new.trabajador_id is distinct from old.trabajador_id
     or new.curso_id is distinct from old.curso_id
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

-- ── B1. Administradores (responsables SST) por empresa ───────────────────────────────────────────────────────
create table public.admins (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete restrict,
  -- Se guarda en minúsculas y sin espacios: es la llave del login por código.
  email      text not null unique check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  nombre     text,
  activo     boolean not null default true,
  created_at timestamptz not null default now()
);
create index admins_empresa_id_idx on public.admins (empresa_id);

create table public.admin_sesiones (
  id         uuid primary key default gen_random_uuid(),
  admin_id   uuid not null references public.admins (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index admin_sesiones_admin_id_idx on public.admin_sesiones (admin_id);

-- Límite de solicitudes de código y de códigos fallidos por correo (ventana deslizante; lo aplica el backend).
-- Se registra para cualquier correo (exista o no como admin): el límite no revela qué correos son admins.
create table public.admin_otp_eventos (
  id         uuid primary key default gen_random_uuid(),
  email      text not null,
  tipo       text not null check (tipo in ('solicitud', 'fallo')),
  created_at timestamptz not null default now()
);
create index admin_otp_eventos_email_idx on public.admin_otp_eventos (email, tipo, created_at);

-- ── B2. Bitácora de acciones del admin ───────────────────────────────────────────────────────────────────────
create table public.audit_log (
  id         uuid primary key default gen_random_uuid(),
  admin_id   uuid not null references public.admins (id) on delete restrict,
  empresa_id uuid not null references public.empresas (id) on delete restrict,
  accion     text not null,
  entidad    text not null,
  entidad_id text,
  detalle    jsonb not null default '{}'::jsonb check (jsonb_typeof(detalle) = 'object'),
  created_at timestamptz not null default now()
);
create index audit_log_admin_id_idx on public.audit_log (admin_id);
create index audit_log_empresa_created_idx on public.audit_log (empresa_id, created_at desc);

-- ── B3. Consultas del panel (cumplimiento por trabajador) ────────────────────────────────────────────────────
-- Estado de cada trabajador de la empresa en un curso:
--   completado  = tiene certificado vigente (no revocado);
--   sin_iniciar = no ha visto video, no tiene intentos ni identificación ni certificado;
--   en_progreso = cualquier otro caso (incluye certificado revocado).
create function public.admin_estado_trabajadores(p_empresa_id uuid, p_curso_id uuid)
returns table (
  trabajador_id        uuid,
  cedula               text,
  nombre               text,
  cargo                text,
  tipo                 text,
  porcentaje_video     numeric,
  video_completado     boolean,
  intentos_usados      integer,
  mejor_puntaje        integer,
  total_preguntas      integer,
  peligros             boolean,
  certificado_codigo   text,
  certificado_fecha    text,
  certificado_revocado boolean,
  estado               text
)
language sql
stable
set search_path = ''
as $$
  select
    t.id,
    t.cedula,
    t.nombre,
    t.cargo,
    t.tipo,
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
      when coalesce(p.segundos_vistos, 0) = 0 and coalesce(i.todos, 0) = 0 and ip.id is null and c.id is null
        then 'sin_iniciar'
      else 'en_progreso'
    end
  from public.trabajadores t
  left join public.progreso_video p on p.trabajador_id = t.id and p.curso_id = p_curso_id
  left join lateral (
    select
      -- Intentos que cuentan para el límite: cerrados y no archivados.
      count(*) filter (where not x.archivado and x.finalizado_at is not null) as usados,
      count(*) as todos,
      max(x.puntaje) as mejor,
      (array_agg(x.total order by x.puntaje desc nulls last))[1] as total_mejor
    from public.intentos x
    where x.trabajador_id = t.id and x.curso_id = p_curso_id
  ) i on true
  left join public.identificaciones_peligros ip on ip.trabajador_id = t.id and ip.curso_id = p_curso_id
  left join public.certificados c on c.trabajador_id = t.id and c.curso_id = p_curso_id
  where t.empresa_id = p_empresa_id
$$;

-- Lista filtrada y paginada (`p_limite` null = todas, para exportar). `total` = filas que cumplen el filtro.
-- Filtros opcionales con `default null` (el backend omite los que no aplican).
create function public.admin_listar_trabajadores(
  p_empresa_id uuid,
  p_curso_id   uuid,
  p_buscar     text default null,
  p_estado     text default null,
  p_tipo       text default null,
  p_limite     integer default null,
  p_offset     integer default 0
)
returns table (
  trabajador_id        uuid,
  cedula               text,
  nombre               text,
  cargo                text,
  tipo                 text,
  porcentaje_video     numeric,
  video_completado     boolean,
  intentos_usados      integer,
  mejor_puntaje        integer,
  total_preguntas      integer,
  peligros             boolean,
  certificado_codigo   text,
  certificado_fecha    text,
  certificado_revocado boolean,
  estado               text,
  total                bigint
)
language sql
stable
set search_path = ''
as $$
  select e.*, count(*) over () as total
  from public.admin_estado_trabajadores(p_empresa_id, p_curso_id) e
  where (p_buscar is null or position(lower(p_buscar) in lower(e.nombre)) > 0 or position(p_buscar in e.cedula) > 0)
    and (p_estado is null or e.estado = p_estado)
    and (p_tipo is null or e.tipo = p_tipo)
  order by lower(e.nombre), e.cedula
  limit p_limite
  offset coalesce(p_offset, 0)
$$;

create function public.admin_resumen(p_empresa_id uuid, p_curso_id uuid)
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
  from public.admin_estado_trabajadores(p_empresa_id, p_curso_id) e
$$;

-- Supabase da EXECUTE por defecto a anon/authenticated en funciones de `public`: se quita (solo el backend).
revoke execute on function public.admin_estado_trabajadores(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.admin_listar_trabajadores(uuid, uuid, text, text, text, integer, integer) from public, anon, authenticated;
revoke execute on function public.admin_resumen(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_estado_trabajadores(uuid, uuid) to service_role;
grant execute on function public.admin_listar_trabajadores(uuid, uuid, text, text, text, integer, integer) to service_role;
grant execute on function public.admin_resumen(uuid, uuid) to service_role;

-- ── Datos de referencia: catálogo GTC 45 (también en producción; idempotente) ───────────────────────────────
insert into public.peligros_catalogo (categoria, nombre, orden)
values
  ('Biológico', 'Virus (contagio entre personas)', 1),
  ('Biológico', 'Bacterias y hongos (agua estancada, residuos)', 2),
  ('Biológico', 'Picaduras y mordeduras (insectos, animales)', 3),
  ('Biológico', 'Fluidos o excrementos (baños, residuos orgánicos)', 4),
  ('Físico', 'Ruido (maquinaria, herramientas)', 1),
  ('Físico', 'Iluminación deficiente o en exceso', 2),
  ('Físico', 'Vibración (taladros, compactadores)', 3),
  ('Físico', 'Temperaturas extremas (calor o frío)', 4),
  ('Físico', 'Radiación solar (trabajo a la intemperie)', 5),
  ('Químico', 'Polvos (cemento, sílice, madera)', 1),
  ('Químico', 'Gases y vapores (solventes, pinturas)', 2),
  ('Químico', 'Humos metálicos (soldadura)', 3),
  ('Químico', 'Líquidos (combustibles, aceites, ácidos)', 4),
  ('Psicosocial', 'Carga mental y presión de tiempo', 1),
  ('Psicosocial', 'Jornadas extensas o trabajo nocturno', 2),
  ('Psicosocial', 'Monotonía y tareas repetitivas', 3),
  ('Psicosocial', 'Relaciones interpersonales difíciles', 4),
  ('Biomecánico', 'Postura prolongada (de pie o sentado)', 1),
  ('Biomecánico', 'Postura forzada (agachado, brazos arriba)', 2),
  ('Biomecánico', 'Movimientos repetitivos', 3),
  ('Biomecánico', 'Manipulación manual de cargas', 4),
  ('Condiciones de seguridad', 'Trabajo en alturas', 1),
  ('Condiciones de seguridad', 'Riesgo eléctrico', 2),
  ('Condiciones de seguridad', 'Mecánico (herramientas, máquinas y equipos)', 3),
  ('Condiciones de seguridad', 'Locativo (pisos, superficies, orden y aseo)', 4),
  ('Condiciones de seguridad', 'Tránsito y movilidad vial', 5),
  ('Condiciones de seguridad', 'Tecnológico (incendio, explosión, fuga)', 6),
  ('Fenómenos naturales', 'Sismo', 1),
  ('Fenómenos naturales', 'Inundación', 2),
  ('Fenómenos naturales', 'Lluvias fuertes y tormentas eléctricas', 3),
  ('Fenómenos naturales', 'Deslizamiento o derrumbe', 4)
on conflict (categoria, nombre) do nothing;

-- ── Seguridad (igual que 0001–0003) ──────────────────────────────────────────────────────────────────────────
alter table public.peligros_catalogo         enable row level security;
alter table public.identificaciones_peligros enable row level security;
alter table public.identificacion_items      enable row level security;
alter table public.admins                    enable row level security;
alter table public.admin_sesiones            enable row level security;
alter table public.admin_otp_eventos         enable row level security;
alter table public.audit_log                 enable row level security;

-- Los privilegios por defecto vuelven a dar TRUNCATE/REFERENCES/TRIGGER a las tablas nuevas (ver 0002).
revoke truncate, references, trigger on all tables in schema public from service_role;
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
