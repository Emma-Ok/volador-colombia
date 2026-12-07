-- 0012 · Audiencias separadas: trabajadores y contratistas.
--
-- 1. `trabajadores.tipo` ('Trabajador' | 'Contratista', de 0001) es la AUDIENCIA de la persona: ahora obligatorio
--    (los nulos pasan a 'Trabajador'). El login es el mismo; después de autenticar, el backend enruta según el tipo:
--    un contratista nunca llama `/api/sst/*` (ni un trabajador `/api/contratistas/*`).
-- 2. `empresas_contratistas` (nombre, NIT) por empresa y FK opcional del contratista a la suya.
-- 3. `programas.audiencia`: cada programa pertenece a UNA audiencia; un activo por empresa y audiencia.
--    Programa "Ingreso de contratistas" (Proyecto Cobrasco) de VOLADOR (dev); sus actividades llegan en 0013.
-- 4. Panel: la pestaña Trabajadores (admin_estado_trabajadores y las funciones que la usan) mide solo a los
--    trabajadores; los contratistas tienen su propia pestaña (0014).
--
-- Seguridad igual que 0001–0011: RLS sin políticas, privilegios solo para service_role.

-- ── 1. Tipo obligatorio ──────────────────────────────────────────────────────────────────────────────────────
update public.trabajadores set tipo = 'Trabajador' where tipo is null;
alter table public.trabajadores
  alter column tipo set default 'Trabajador',
  alter column tipo set not null;

-- ── 2. Empresas contratistas ─────────────────────────────────────────────────────────────────────────────────
create table public.empresas_contratistas (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete restrict,
  nombre     text not null check (btrim(nombre) <> '' and char_length(nombre) <= 160),
  -- Dígitos, puntos y guion (900.123.456-7); se compara tal cual lo normaliza el backend.
  nit        text not null check (nit ~ '^[0-9][0-9.-]{4,19}$'),
  created_at timestamptz not null default now(),
  -- También es el índice de la FK `empresa_id`.
  unique (empresa_id, nit)
);
alter table public.empresas_contratistas enable row level security;

comment on table public.empresas_contratistas is
  'Empresas contratistas (nombre y NIT) de cada empresa; los contratistas apuntan a la suya (opcional).';

alter table public.trabajadores
  add column empresa_contratista_id uuid references public.empresas_contratistas (id) on delete restrict,
  add constraint trabajadores_empresa_contratista_solo_contratista
    check (empresa_contratista_id is null or tipo = 'Contratista');
create index trabajadores_empresa_contratista_id_idx on public.trabajadores (empresa_contratista_id);

-- ── 3. Programas por audiencia ───────────────────────────────────────────────────────────────────────────────
alter table public.programas
  add column audiencia text not null default 'trabajador' check (audiencia in ('trabajador', 'contratista'));

drop index public.programas_un_activo_idx;
create unique index programas_un_activo_idx on public.programas (empresa_id, audiencia) where activo;

do $$
declare
  v_empresa uuid;
begin
  select e.id into v_empresa from public.empresas e where e.codigo_acceso = 'VOLADOR';
  if v_empresa is null then return; end if;
  if exists (select 1 from public.programas p where p.empresa_id = v_empresa and p.audiencia = 'contratista') then return; end if;
  insert into public.programas (empresa_id, nombre, proyecto, audiencia)
  values (v_empresa, 'Ingreso de contratistas', 'Proyecto Cobrasco', 'contratista');
end;
$$;

-- ── 4. Panel: la pestaña Trabajadores mide solo a los trabajadores ───────────────────────────────────────────
-- (misma firma y salida que 0008: admin_listar_trabajadores y admin_resumen la siguen usando).
create or replace function public.admin_estado_trabajadores(p_empresa_id uuid, p_programa_id uuid)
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
    select a.id, a.tipo, a.curso_id, a.config, s.orden as seccion_orden, a.orden
    from public.actividades a
    join public.secciones s on s.id = a.seccion_id
    where s.programa_id = p_programa_id
  ),
  principal as (
    select acts.curso_id from acts
    where acts.tipo = 'evaluacion' or (acts.tipo = 'modulo' and (acts.config ->> 'evaluacion')::boolean)
    order by acts.seccion_orden, acts.orden limit 1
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
  -- Solo la audiencia `trabajador`: los contratistas tienen su propia pestaña y su propio programa.
  where t.empresa_id = p_empresa_id and t.tipo = 'Trabajador'
$$;
revoke execute on function public.admin_estado_trabajadores(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_estado_trabajadores(uuid, uuid) to service_role;

-- ── Seguridad (igual que 0001–0011) ──────────────────────────────────────────────────────────────────────────
revoke truncate, references, trigger on all tables in schema public from service_role;
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
