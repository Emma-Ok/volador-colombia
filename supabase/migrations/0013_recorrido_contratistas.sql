-- 0013 · Recorrido del contratista: evaluación con puntaje por pregunta, formatos de visitantes y documentos.
--
-- 1. `preguntas.puntos` (por defecto 1: el puntaje sigue siendo el número de respuestas correctas). La nota mínima
--    pasa a ser de puntos: se quita `cursos_nota_minima_alcanzable` (el backend comprueba que los puntos
--    calificables del intento alcancen la nota mínima).
-- 2. Actividad `documento` (`config.requisito`: un documento o `vacunas`).
-- 3. `contratista_requisitos` (estado por requisito: pendiente, enviado, no_posee, aprobado, rechazado) y
--    `contratista_archivos` (historial de archivos; no se actualizan) + bucket privado `contratistas`
--    (PDF/JPG/PNG, 10 MB; el backend comprueba el tipo por los primeros bytes).
-- 4. Programa "Ingreso de contratistas" de VOLADOR (dev; seed.sql repite el bloque): módulo de inducción de
--    seguridad para visitantes, TH-FOR-011, SST-FOR-057, SST-FOR-065, SST-FOR-106 y cinco documentos.
--
-- Seguridad igual que 0001–0012: RLS sin políticas, privilegios solo para service_role.

-- ── 1. Puntaje por pregunta ──────────────────────────────────────────────────────────────────────────────────
alter table public.preguntas
  add column puntos smallint not null default 1 check (puntos between 1 and 100);
alter table public.cursos drop constraint cursos_nota_minima_alcanzable;

-- ── 2. Actividad `documento` ─────────────────────────────────────────────────────────────────────────────────
alter table public.actividades drop constraint actividades_tipo_check;
alter table public.actividades add constraint actividades_tipo_check
  check (tipo in ('formato', 'video', 'evaluacion', 'peligros', 'asistencia', 'enlace', 'modulo', 'documento'));
alter table public.actividades add constraint actividades_documento_requisito check (
  tipo <> 'documento'
  or config ->> 'requisito' in ('cedula', 'seguridad_social', 'entrega_epp', 'induccion_empresa', 'vacunas')
);

-- ── 3. Requisitos y archivos del contratista ─────────────────────────────────────────────────────────────────
create table public.contratista_requisitos (
  id                   uuid primary key default gen_random_uuid(),
  trabajador_id        uuid not null references public.trabajadores (id) on delete cascade,
  requisito            text not null check (requisito in (
                         'cedula', 'seguridad_social', 'entrega_epp', 'induccion_empresa',
                         'vacuna_tetano', 'vacuna_hepatitis_b', 'vacuna_fiebre_amarilla')),
  estado               text not null default 'pendiente'
                         check (estado in ('pendiente', 'enviado', 'no_posee', 'aprobado', 'rechazado')),
  -- Seguridad social / ARL: hasta cuándo está vigente (alertas de vencimiento del panel).
  fecha_vigencia       date,
  -- "No poseo este documento": novedad para el responsable SST (motivo opcional).
  no_posee_motivo      text check (char_length(no_posee_motivo) <= 500),
  novedad_at           timestamptz,
  novedad_aceptada_at  timestamptz,
  novedad_aceptada_por uuid references public.admins (id) on delete set null,
  rechazo_motivo       text check (char_length(rechazo_motivo) <= 500),
  revisado_por         uuid references public.admins (id) on delete set null,
  revisado_at          timestamptz,
  enviado_at           timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (trabajador_id, requisito),
  constraint contratista_requisitos_vigencia check (fecha_vigencia is null or requisito = 'seguridad_social'),
  constraint contratista_requisitos_rechazo check (estado <> 'rechazado' or rechazo_motivo is not null)
);
alter table public.contratista_requisitos enable row level security;
create index contratista_requisitos_vigencia_idx on public.contratista_requisitos (fecha_vigencia)
  where fecha_vigencia is not null;
create index contratista_requisitos_novedad_por_idx on public.contratista_requisitos (novedad_aceptada_por);
create index contratista_requisitos_revisado_por_idx on public.contratista_requisitos (revisado_por);
comment on table public.contratista_requisitos is
  'Estado de cada requisito documental del contratista (0013). Lo decide el backend; lo revisa el responsable SST.';

create table public.contratista_archivos (
  id              uuid primary key default gen_random_uuid(),
  trabajador_id   uuid not null references public.trabajadores (id) on delete cascade,
  requisito       text not null check (requisito in (
                    'cedula', 'seguridad_social', 'entrega_epp', 'induccion_empresa',
                    'vacuna_tetano', 'vacuna_hepatitis_b', 'vacuna_fiebre_amarilla')),
  -- Solo vacunas: número de dosis y fecha de aplicación.
  dosis           smallint check (dosis between 1 and 3),
  fecha_dosis     date,
  path            text not null unique,
  mime            text not null check (mime in ('application/pdf', 'image/jpeg', 'image/png')),
  bytes           integer not null check (bytes between 1 and 10485760),
  sha256          text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  nombre_original text not null check (char_length(nombre_original) between 1 and 200),
  created_at      timestamptz not null default now(),
  constraint contratista_archivos_dosis check ((dosis is null) = (requisito not like 'vacuna_%'))
);
alter table public.contratista_archivos enable row level security;
create index contratista_archivos_trabajador_idx on public.contratista_archivos (trabajador_id, requisito, created_at desc);
comment on table public.contratista_archivos is
  'Historial de soportes del contratista (0013): cada subida es una fila nueva; no se actualizan.';

-- Evidencia: un archivo subido no se modifica (sí se borra con el contratista).
create or replace function public.contratista_archivos_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'contratista_archivos no se modifica' using errcode = 'check_violation';
end;
$$;
create trigger contratista_archivos_inmutable
  before update on public.contratista_archivos
  for each row execute function public.contratista_archivos_inmutable();
revoke execute on function public.contratista_archivos_inmutable() from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('contratistas', 'contratistas', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

-- ── 4. Programa de contratistas de VOLADOR ───────────────────────────────────────────────────────────────────
-- Los datos (curso, preguntas, formatos SST-FOR-065/106, secciones y actividades) están en la migración 0015
-- (idempotente) y en supabase/seed.sql.

-- ── Seguridad (igual que 0001–0012) ──────────────────────────────────────────────────────────────────────────
revoke truncate, references, trigger on all tables in schema public from service_role;
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
