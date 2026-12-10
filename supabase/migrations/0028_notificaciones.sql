-- 0028 · Notificaciones para administradores (fase 1), configurables desde el panel por el rol `sst`.
--
-- `notificacion_reglas`: una regla por empresa y evento (activa, prioridad, plantillas de título y mensaje con
-- variables `{nombre}`, `{curso}`, …, parámetros y destinatarios). Las variables permitidas por evento las valida
-- el backend (`@volador/shared/notificaciones-reglas`); la base solo acota longitudes y valores.
-- `notificaciones`: una fila por destinatario, con el texto YA renderizado (lo que el admin vio es lo que quedó).
-- El texto nunca lleva datos de salud ni respuestas del trabajador: solo nombre, curso/programa/formato, sede y
-- un enlace interno del panel.
--
-- Eventos: reporte_riesgo_nuevo (identificación de peligros), evaluacion_reprobada_max_intentos,
-- certificado_emitido, formato_firmado e inscripcion_estancada (modelado; su disparador es de la fase 2).
--
-- Reglas por defecto: `notificacion_reglas_por_defecto(empresa)` (idempotente). Se aplica a las empresas que ya
-- existen y, con un trigger, a las que se creen después (seed, QA DEMO), sin repetir bloques en los seeds.
--
-- RLS sin políticas (deny-all para anon/authenticated): solo el backend con la service role.
-- Idempotente.

create table if not exists public.notificacion_reglas (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresas (id) on delete cascade,
  evento            text not null check (evento in (
                      'reporte_riesgo_nuevo', 'evaluacion_reprobada_max_intentos', 'certificado_emitido',
                      'formato_firmado', 'inscripcion_estancada')),
  activa            boolean not null default true,
  prioridad         text not null default 'media' check (prioridad in ('alta', 'media', 'baja')),
  titulo_plantilla  text not null check (btrim(titulo_plantilla) <> '' and char_length(titulo_plantilla) <= 120),
  mensaje_plantilla text not null check (btrim(mensaje_plantilla) <> '' and char_length(mensaje_plantilla) <= 500),
  parametros        jsonb not null default '{}'::jsonb check (jsonb_typeof(parametros) = 'object'),
  -- `todos_sst`: los admins activos con rol sst de la empresa; `especificos`: los de `admins_destino`.
  destinatarios     text not null default 'todos_sst' check (destinatarios in ('todos_sst', 'especificos')),
  admins_destino    uuid[] not null default '{}',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint notificacion_reglas_empresa_evento_key unique (empresa_id, evento),
  constraint notificacion_reglas_destino_check check (
    (destinatarios = 'todos_sst' and cardinality(admins_destino) = 0)
    or (destinatarios = 'especificos' and cardinality(admins_destino) between 1 and 50))
);

create table if not exists public.notificaciones (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references public.empresas (id) on delete cascade,
  admin_id     uuid not null references public.admins (id) on delete cascade,
  regla_id     uuid references public.notificacion_reglas (id) on delete set null,
  evento       text not null check (evento in (
                 'reporte_riesgo_nuevo', 'evaluacion_reprobada_max_intentos', 'certificado_emitido',
                 'formato_firmado', 'inscripcion_estancada')),
  prioridad    text not null check (prioridad in ('alta', 'media', 'baja')),
  titulo       text not null check (btrim(titulo) <> '' and char_length(titulo) <= 300),
  mensaje      text not null check (btrim(mensaje) <> '' and char_length(mensaje) <= 1000),
  -- Solo rutas internas del panel (nunca una URL externa).
  enlace       text check (enlace is null or enlace ~ '^/admin(/[A-Za-z0-9/_-]*)?$'),
  entidad_tipo text check (entidad_tipo is null or entidad_tipo ~ '^[a-z_]{1,40}$'),
  entidad_id   uuid,
  leida_en     timestamptz,
  creada_en    timestamptz not null default now()
);

create index if not exists notificaciones_admin_leida_idx on public.notificaciones (admin_id, leida_en);
create index if not exists notificaciones_admin_creada_idx on public.notificaciones (admin_id, creada_en desc);
create index if not exists notificaciones_empresa_idx on public.notificaciones (empresa_id);
create index if not exists notificaciones_regla_idx on public.notificaciones (regla_id);

alter table public.notificacion_reglas enable row level security;
alter table public.notificaciones enable row level security;

-- Una regla por evento con los textos por defecto (no pisa las que ya existen).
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
     '{"dias": 7}'::jsonb)
  on conflict (empresa_id, evento) do nothing;
$$;

create or replace function public.notificacion_reglas_empresa_nueva()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform public.notificacion_reglas_por_defecto(new.id);
  return new;
end;
$$;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'empresas_notificacion_reglas'
                   and tgrelid = 'public.empresas'::regclass) then
    create trigger empresas_notificacion_reglas
      after insert on public.empresas
      for each row execute function public.notificacion_reglas_empresa_nueva();
  end if;
end $$;

select public.notificacion_reglas_por_defecto(e.id) from public.empresas e;

revoke all on function public.notificacion_reglas_por_defecto(uuid) from public, anon, authenticated;
revoke all on function public.notificacion_reglas_empresa_nueva() from public, anon, authenticated;
grant execute on function public.notificacion_reglas_por_defecto(uuid) to service_role;

revoke all on public.notificacion_reglas, public.notificaciones from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
