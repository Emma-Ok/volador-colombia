-- 0029 · Reportes de actos y condiciones inseguras dentro del portal (antes, un Google Form externo).
--
-- `reporte_categorias`: catálogo por empresa que el responsable SST activa, renombra y ordena desde el panel.
-- `reportes_condicion`: el reporte de la persona (trabajador o contratista) con su consecutivo legible (RCI-0001),
--   tipo (acto | condición), categoría, lugar, sede opcional, descripción, foto opcional (bucket privado
--   `reportes`) y la gestión del responsable SST (estado, responsable, acción correctiva, fecha de compromiso).
-- `reporte_eventos`: historial de la gestión (creación, cambios de estado, asignaciones y comentarios) con el admin,
--   antes/después y fecha. Los comentarios son internos: nunca llegan al trabajador.
-- `empresa_ajustes`: ajustes de la empresa editables desde el panel. Por ahora, el canal de reporte: `interno`
--   (por defecto) o `externo` con la URL del formulario (precargada con el Google Form que se usaba).
-- Notificaciones: evento `reporte_condicion_nuevo` (solo en el panel) con su regla por defecto.
--
-- Categorías, ajustes y la regla nueva se crean para las empresas existentes y, con un trigger, para las nuevas.
-- RLS sin políticas (deny-all para anon/authenticated): solo el backend con la service role.
-- Idempotente.

-- ── 1. Categorías ────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.reporte_categorias (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references public.empresas (id) on delete cascade,
  nombre      text not null check (btrim(nombre) <> '' and char_length(nombre) <= 80),
  descripcion text check (descripcion is null or char_length(descripcion) <= 300),
  activa      boolean not null default true,
  orden       integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint reporte_categorias_empresa_nombre_key unique (empresa_id, nombre)
);

create index if not exists reporte_categorias_empresa_orden_idx on public.reporte_categorias (empresa_id, orden);

-- ── 2. Reportes ──────────────────────────────────────────────────────────────────────────────────────────────
create sequence if not exists public.reportes_condicion_consecutivo_seq;

-- RCI-0001 … RCI-9999, RCI-10000 (nunca se recorta).
create or replace function public.reporte_consecutivo()
returns text
language sql
volatile
set search_path = ''
as $$
  select 'RCI-' || lpad(n::text, greatest(4, char_length(n::text)), '0')
  from (select nextval('public.reportes_condicion_consecutivo_seq') as n) s;
$$;

create table if not exists public.reportes_condicion (
  id                    uuid primary key default gen_random_uuid(),
  empresa_id            uuid not null references public.empresas (id) on delete cascade,
  consecutivo           text not null default public.reporte_consecutivo(),
  trabajador_id         uuid not null references public.trabajadores (id) on delete restrict,
  tipo                  text not null check (tipo in ('acto', 'condicion')),
  categoria_id          uuid not null references public.reporte_categorias (id) on delete restrict,
  lugar                 text not null check (btrim(lugar) <> '' and char_length(lugar) <= 200),
  sede                  text check (sede is null or (btrim(sede) <> '' and char_length(sede) <= 120)),
  descripcion           text not null check (btrim(descripcion) <> '' and char_length(descripcion) <= 1000),
  -- Foto opcional en el bucket privado `reportes` (`<empresa>/<reporte>-<aleatorio>.<ext>`).
  foto_path             text,
  foto_mime             text check (foto_mime is null or foto_mime in ('image/jpeg', 'image/png', 'image/webp')),
  foto_bytes            integer check (foto_bytes is null or foto_bytes between 1 and 5242880),
  foto_clave            uuid,
  estado                text not null default 'abierto'
                          check (estado in ('abierto', 'en_gestion', 'cerrado', 'descartado')),
  responsable_admin_id  uuid references public.admins (id) on delete set null,
  accion_correctiva     text check (accion_correctiva is null or (btrim(accion_correctiva) <> '' and char_length(accion_correctiva) <= 1000)),
  fecha_compromiso      date,
  cerrado_en            timestamptz,
  -- Reintento del mismo envío (la respuesta se perdió por la señal): devuelve el reporte ya creado.
  clave_idempotencia    uuid,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint reportes_condicion_consecutivo_key unique (consecutivo),
  constraint reportes_condicion_clave_key unique (trabajador_id, clave_idempotencia),
  constraint reportes_condicion_foto_check check (
    (foto_path is null and foto_mime is null and foto_bytes is null)
    or (foto_path is not null and foto_mime is not null and foto_bytes is not null)),
  -- Cerrado ⇔ con acción correctiva y fecha de cierre.
  constraint reportes_condicion_cierre_check check (
    (estado = 'cerrado' and accion_correctiva is not null and cerrado_en is not null)
    or (estado <> 'cerrado' and cerrado_en is null))
);

create index if not exists reportes_condicion_empresa_creado_idx on public.reportes_condicion (empresa_id, created_at desc);
create index if not exists reportes_condicion_empresa_estado_idx on public.reportes_condicion (empresa_id, estado);
create index if not exists reportes_condicion_trabajador_idx on public.reportes_condicion (trabajador_id, created_at desc);
create index if not exists reportes_condicion_categoria_idx on public.reportes_condicion (categoria_id);
create index if not exists reportes_condicion_responsable_idx on public.reportes_condicion (responsable_admin_id);

-- ── 3. Historial de la gestión ───────────────────────────────────────────────────────────────────────────────
create table if not exists public.reporte_eventos (
  id          uuid primary key default gen_random_uuid(),
  reporte_id  uuid not null references public.reportes_condicion (id) on delete cascade,
  empresa_id  uuid not null references public.empresas (id) on delete cascade,
  -- Null en la creación (la hace el trabajador) o si el admin se eliminó después.
  admin_id    uuid references public.admins (id) on delete set null,
  tipo        text not null check (tipo in ('creado', 'estado', 'asignacion', 'gestion', 'comentario')),
  comentario  text check (comentario is null or (btrim(comentario) <> '' and char_length(comentario) <= 1000)),
  antes       jsonb,
  despues     jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists reporte_eventos_reporte_idx on public.reporte_eventos (reporte_id, created_at);
create index if not exists reporte_eventos_empresa_idx on public.reporte_eventos (empresa_id);
create index if not exists reporte_eventos_admin_idx on public.reporte_eventos (admin_id);

-- ── 4. Ajustes de la empresa (canal de reporte) ──────────────────────────────────────────────────────────────
create table if not exists public.empresa_ajustes (
  empresa_id         uuid primary key references public.empresas (id) on delete cascade,
  canal_reporte      text not null default 'interno' check (canal_reporte in ('interno', 'externo')),
  canal_reporte_url  text check (canal_reporte_url is null
                       or (canal_reporte_url ~ '^https://[^\s]+$' and char_length(canal_reporte_url) <= 500)),
  updated_at         timestamptz not null default now(),
  updated_by         uuid references public.admins (id) on delete set null,
  constraint empresa_ajustes_canal_check check (canal_reporte = 'interno' or canal_reporte_url is not null)
);

create index if not exists empresa_ajustes_updated_by_idx on public.empresa_ajustes (updated_by);

alter table public.reporte_categorias enable row level security;
alter table public.reportes_condicion enable row level security;
alter table public.reporte_eventos enable row level security;
alter table public.empresa_ajustes enable row level security;

-- ── 5. Bucket privado de las fotos (solo el backend; el panel las abre con un enlace firmado propio) ──────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('reportes', 'reportes', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- ── 6. Valores por defecto de una empresa (categorías y canal), idempotentes ─────────────────────────────────
create or replace function public.reportes_por_defecto(p_empresa_id uuid)
returns void
language sql
set search_path = ''
as $$
  insert into public.reporte_categorias (empresa_id, nombre, orden)
  values
    (p_empresa_id, 'Agua acumulada / criaderos de mosquitos', 1),
    (p_empresa_id, 'Orden y aseo', 2),
    (p_empresa_id, 'Equipos o herramientas', 3),
    (p_empresa_id, 'Eléctrico', 4),
    (p_empresa_id, 'Trabajo en alturas', 5),
    (p_empresa_id, 'No uso de EPP', 6),
    (p_empresa_id, 'Químicos', 7),
    (p_empresa_id, 'Animales', 8),
    (p_empresa_id, 'Otro', 9)
  on conflict (empresa_id, nombre) do nothing;

  insert into public.empresa_ajustes (empresa_id, canal_reporte, canal_reporte_url)
  values (p_empresa_id, 'interno',
          'https://docs.google.com/forms/d/e/1FAIpQLSebiJLmvo5GncZrBAr6--4aeitWwU6f8s-VSJljEBklSJC39A/viewform')
  on conflict (empresa_id) do nothing;
$$;

create or replace function public.reportes_empresa_nueva()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform public.reportes_por_defecto(new.id);
  return new;
end;
$$;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'empresas_reportes_por_defecto'
                   and tgrelid = 'public.empresas'::regclass) then
    create trigger empresas_reportes_por_defecto
      after insert on public.empresas
      for each row execute function public.reportes_empresa_nueva();
  end if;
end $$;

select public.reportes_por_defecto(e.id) from public.empresas e;

-- ── 7. Notificación del reporte nuevo ────────────────────────────────────────────────────────────────────────
alter table public.notificacion_reglas drop constraint if exists notificacion_reglas_evento_check;
alter table public.notificacion_reglas add constraint notificacion_reglas_evento_check check (evento in (
  'reporte_riesgo_nuevo', 'evaluacion_reprobada_max_intentos', 'certificado_emitido',
  'formato_firmado', 'inscripcion_estancada', 'reporte_condicion_nuevo'));
alter table public.notificaciones drop constraint if exists notificaciones_evento_check;
alter table public.notificaciones add constraint notificaciones_evento_check check (evento in (
  'reporte_riesgo_nuevo', 'evaluacion_reprobada_max_intentos', 'certificado_emitido',
  'formato_firmado', 'inscripcion_estancada', 'reporte_condicion_nuevo'));

-- Misma función de la 0028 con la sexta regla (no pisa las que ya existen).
create or replace function public.notificacion_reglas_por_defecto(p_empresa_id uuid)
returns void
language sql
set search_path = ''
as $$
  insert into public.notificacion_reglas (empresa_id, evento, activa, prioridad, titulo_plantilla, mensaje_plantilla, parametros)
  values
    (p_empresa_id, 'reporte_riesgo_nuevo', true, 'alta',
     'Nuevo reporte de peligros: {nombre}',
     '{nombre} ({sede}) registró la identificación de peligros de {curso}. Revísala en el consolidado de peligros.',
     '{}'::jsonb),
    (p_empresa_id, 'evaluacion_reprobada_max_intentos', true, 'alta',
     '{nombre} agotó los intentos de la evaluación',
     '{nombre} ({sede}) reprobó el último intento de la evaluación de {curso}. Debe volver a ver el video antes de repetirla.',
     '{}'::jsonb),
    (p_empresa_id, 'certificado_emitido', true, 'baja',
     'Certificado emitido: {nombre}',
     '{nombre} ({sede}) completó {programa} y recibió su certificado.',
     '{}'::jsonb),
    (p_empresa_id, 'formato_firmado', true, 'media',
     'Formato firmado: {formato}',
     '{nombre} ({sede}) firmó el formato {formato}.',
     '{}'::jsonb),
    (p_empresa_id, 'inscripcion_estancada', true, 'media',
     '{nombre} lleva {dias} días sin avanzar',
     '{nombre} ({sede}) no registra avance en {programa} desde hace {dias} días o más.',
     '{"dias": 7}'::jsonb),
    (p_empresa_id, 'reporte_condicion_nuevo', true, 'alta',
     'Nuevo reporte {consecutivo}: {tipo}',
     '{nombre} reportó {tipo} en {lugar} (categoría: {categoria}). Revísalo y asigna un responsable.',
     '{}'::jsonb)
  on conflict (empresa_id, evento) do nothing;
$$;

select public.notificacion_reglas_por_defecto(e.id) from public.empresas e;

-- ── 8. Lecturas del panel ────────────────────────────────────────────────────────────────────────────────────
-- Contadores de la cabecera: vencido = fecha de compromiso anterior a `p_hoy` (Bogotá) y aún abierto o en gestión.
create or replace function public.reporte_contadores(p_empresa_id uuid, p_hoy date)
returns table (abiertos bigint, en_gestion bigint, vencidos bigint, cerrados bigint, descartados bigint, total bigint)
language sql
stable
set search_path = ''
as $$
  select
    count(*) filter (where r.estado = 'abierto'),
    count(*) filter (where r.estado = 'en_gestion'),
    count(*) filter (where r.estado in ('abierto', 'en_gestion') and r.fecha_compromiso < p_hoy),
    count(*) filter (where r.estado = 'cerrado'),
    count(*) filter (where r.estado = 'descartado'),
    count(*)
  from public.reportes_condicion r
  where r.empresa_id = p_empresa_id;
$$;

-- Sedes para el filtro: las de los reportes y las registradas en las personas de la empresa.
create or replace function public.reporte_sedes(p_empresa_id uuid)
returns table (sede text)
language sql
stable
set search_path = ''
as $$
  select distinct x.s
  from (
    select btrim(r.sede) as s from public.reportes_condicion r where r.empresa_id = p_empresa_id and r.sede is not null
    union
    select btrim(t.sede) from public.trabajadores t where t.empresa_id = p_empresa_id and t.sede is not null
  ) x
  where x.s <> ''
  order by x.s;
$$;

-- ── Seguridad (igual que las demás) ──────────────────────────────────────────────────────────────────────────
revoke all on function public.reporte_contadores(uuid, date) from public, anon, authenticated;
revoke all on function public.reporte_sedes(uuid) from public, anon, authenticated;
grant execute on function public.reporte_contadores(uuid, date) to service_role;
grant execute on function public.reporte_sedes(uuid) to service_role;
revoke all on function public.reporte_consecutivo() from public, anon, authenticated;
revoke all on function public.reportes_por_defecto(uuid) from public, anon, authenticated;
revoke all on function public.reportes_empresa_nueva() from public, anon, authenticated;
revoke all on function public.notificacion_reglas_por_defecto(uuid) from public, anon, authenticated;
grant execute on function public.reporte_consecutivo() to service_role;
grant execute on function public.notificacion_reglas_por_defecto(uuid) to service_role;
revoke all on sequence public.reportes_condicion_consecutivo_seq from public, anon, authenticated;
grant usage, select on sequence public.reportes_condicion_consecutivo_seq to service_role;

revoke truncate, references, trigger on all tables in schema public from service_role;
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
