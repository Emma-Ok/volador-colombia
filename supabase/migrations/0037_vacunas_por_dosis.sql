-- 0037 · Vacunas del contratista: aprobar o rechazar cada dosis.
--
-- 1. `vacunas_esquema`: dosis de cada vacuna y días desde la anterior, por empresa (`/admin/configuracion/plazos`), y
--    `empresa_ajustes.margen_atraso_vacuna_dias`. El programa sigue diciendo qué vacunas se piden.
-- 2. `contratista_dosis_revision`: decisión del responsable SST sobre un archivo (`contratista_archivos` es inmutable).
--    Una dosis que se vuelve a cargar es un archivo nuevo, sin revisión. El estado de la vacuna se calcula en el backend.
-- 3. Se conserva lo aprobado: cada dosis cargada de una vacuna aprobada queda aprobada, con su fecha y su revisor. Los
--    rechazos de la vacuna completa no se copian (no dicen qué dosis falló): esas dosis quedan por revisar.
-- 4. El esquema de vacunación pasa a ser dato sensible (Ley 1581), como el concepto médico.
--
-- No se borra ninguna tabla, columna ni fila, y los certificados no se tocan. Sale junto con el Worker: el anterior
-- guarda las vacunas sin la marca de dato sensible y no reconoce los avisos nuevos.

-- ── 1. Esquema por empresa y margen ──────────────────────────────────────────────────────────────────────────
create table if not exists public.vacunas_esquema (
  id                  uuid primary key default gen_random_uuid(),
  empresa_id          uuid not null references public.empresas (id) on delete cascade,
  vacuna              text not null check (vacuna in ('vacuna_tetano', 'vacuna_hepatitis_b', 'vacuna_fiebre_amarilla')),
  dosis               smallint not null check (dosis between 1 and 10),
  dias_desde_anterior integer check (dias_desde_anterior between 0 and 3650),
  constraint vacunas_esquema_primera_dosis check (dosis > 1 or dias_desde_anterior is null),
  constraint vacunas_esquema_dosis_key unique (empresa_id, vacuna, dosis)
);
alter table public.vacunas_esquema enable row level security;
comment on table public.vacunas_esquema is
  'Dosis de cada vacuna y días desde la anterior. Una empresa sin filas usa el esquema por defecto del backend.';

-- La fiebre amarilla (una dosis) ya la pedía el programa: sin fila se quedaría sin esquema.
insert into public.vacunas_esquema (empresa_id, vacuna, dosis, dias_desde_anterior)
select e.id, v.vacuna, v.dosis, v.dias
from public.empresas e
cross join (values
  ('vacuna_tetano', 1, null::integer), ('vacuna_tetano', 2, 28), ('vacuna_tetano', 3, 180),
  ('vacuna_hepatitis_b', 1, null), ('vacuna_hepatitis_b', 2, 28), ('vacuna_hepatitis_b', 3, 150),
  ('vacuna_fiebre_amarilla', 1, null)
) as v (vacuna, dosis, dias)
on conflict (empresa_id, vacuna, dosis) do nothing;

alter table public.empresa_ajustes add column if not exists margen_atraso_vacuna_dias integer not null default 30
  constraint empresa_ajustes_margen_vacuna_check check (margen_atraso_vacuna_dias between 0 and 365);
comment on column public.empresa_ajustes.margen_atraso_vacuna_dias is
  'Días después de la fecha estimada de una dosis antes de darla por atrasada.';

-- El esquema admite hasta 10 dosis; los archivos, hasta 5. Solo se amplía el límite.
alter table public.contratista_archivos drop constraint if exists contratista_archivos_dosis_check;
alter table public.contratista_archivos add constraint contratista_archivos_dosis_check check (dosis between 1 and 10);

-- ── 2. Revisión de cada dosis ────────────────────────────────────────────────────────────────────────────────
create table if not exists public.contratista_dosis_revision (
  id           uuid primary key default gen_random_uuid(),
  archivo_id   uuid not null references public.contratista_archivos (id) on delete cascade,
  estado       text not null check (estado in ('aprobada', 'rechazada')),
  motivo       text check (char_length(motivo) <= 500),
  revisado_por uuid references public.admins (id) on delete set null,
  revisado_en  timestamptz not null default now(),
  constraint contratista_dosis_revision_archivo_key unique (archivo_id),
  constraint contratista_dosis_revision_motivo check (estado <> 'rechazada' or char_length(btrim(coalesce(motivo, ''))) >= 3)
);
alter table public.contratista_dosis_revision enable row level security;
create index if not exists contratista_dosis_revision_revisado_por_idx on public.contratista_dosis_revision (revisado_por);
comment on table public.contratista_dosis_revision is
  'Decisión del responsable SST sobre el archivo de una dosis. Sin fila: por revisar. Dato de salud (Ley 1581).';

-- ── 3. Lo aprobado se conserva ───────────────────────────────────────────────────────────────────────────────
-- El archivo vigente de cada dosis (el más reciente) de las vacunas aprobadas.
insert into public.contratista_dosis_revision (archivo_id, estado, revisado_por, revisado_en)
select distinct on (a.trabajador_id, a.requisito, a.dosis)
  a.id, 'aprobada', r.revisado_por, coalesce(r.revisado_at, r.updated_at)
from public.contratista_archivos a
join public.contratista_requisitos r on r.trabajador_id = a.trabajador_id and r.requisito = a.requisito
where r.estado = 'aprobado' and a.requisito like 'vacuna\_%' and a.dosis is not null
  -- Solo lo que ya estaba subido cuando se aprobó: repetir la migración no aprueba cargas posteriores.
  and a.created_at <= coalesce(r.revisado_at, r.updated_at)
order by a.trabajador_id, a.requisito, a.dosis, a.created_at desc, a.id desc
on conflict (archivo_id) do nothing;

-- ── 4. Dato sensible ─────────────────────────────────────────────────────────────────────────────────────────
update public.contratista_requisitos set sensible = true where requisito like 'vacuna\_%' and not sensible;

alter table public.contratista_requisitos drop constraint if exists contratista_requisitos_sensible;
alter table public.contratista_requisitos add constraint contratista_requisitos_sensible
  check ((requisito <> 'aptitud_medica' and requisito not like 'vacuna\_%') or sensible);
comment on column public.contratista_requisitos.sensible is
  'Dato de salud (Ley 1581): archivos y detalle solo para el rol sst, con auditoría. Obligatorio en aptitud_medica y vacunas.';

-- ── Avisos a la persona ──────────────────────────────────────────────────────────────────────────────────────
alter table public.avisos_trabajador drop constraint if exists avisos_trabajador_evento_check;
alter table public.avisos_trabajador add constraint avisos_trabajador_evento_check check (evento in (
  'recordatorio_pendientes', 'certificado_por_vencer', 'certificado_vencido', 'plazo_por_vencer', 'plazo_vencido',
  'documentos_nuevos', 'vacuna_atrasada', 'vacuna_dosis_rechazada'));

-- ── Escrituras con su auditoría en la misma transacción ──────────────────────────────────────────────────────
-- `p_antes`: lo que vio el responsable SST. Si otra persona la revisó o ya hay un archivo más nuevo → P0002 (409).
create or replace function public.contratista_revisar_dosis(
  p_archivo_id uuid, p_empresa_id uuid, p_admin_id uuid, p_antes text, p_estado text, p_motivo text, p_detalle jsonb
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_archivo public.contratista_archivos%rowtype;
  v_actual  text;
begin
  select a.* into v_archivo
  from public.contratista_archivos a
  join public.trabajadores t on t.id = a.trabajador_id
  where a.id = p_archivo_id and t.empresa_id = p_empresa_id and a.dosis is not null
  for update of a;
  if not found then
    raise exception 'dosis_no_encontrada' using errcode = 'P0002';
  end if;

  select r.estado into v_actual from public.contratista_dosis_revision r where r.archivo_id = p_archivo_id;
  if coalesce(v_actual, 'por_revisar') <> p_antes or exists (
    select 1 from public.contratista_archivos x
    where x.trabajador_id = v_archivo.trabajador_id and x.requisito = v_archivo.requisito and x.dosis = v_archivo.dosis
      and (x.created_at, x.id) > (v_archivo.created_at, v_archivo.id)
  ) then
    raise exception 'dosis_cambio' using errcode = 'P0002';
  end if;

  insert into public.contratista_dosis_revision (archivo_id, estado, motivo, revisado_por, revisado_en)
  values (p_archivo_id, p_estado, p_motivo, p_admin_id, now())
  on conflict (archivo_id) do update
    set estado = excluded.estado, motivo = excluded.motivo,
        revisado_por = excluded.revisado_por, revisado_en = excluded.revisado_en;

  insert into public.audit_log (admin_id, empresa_id, accion, entidad, entidad_id, detalle)
  values (p_admin_id, p_empresa_id, 'revisar_dosis_vacuna', 'contratista_archivos', p_archivo_id, p_detalle);
end;
$$;

-- `p_esquema`: [{"vacuna": "vacuna_tetano", "dosis": 1, "dias": null}, …], completo (lo que no venga se quita).
create or replace function public.vacunas_guardar_esquema(
  p_empresa_id uuid, p_admin_id uuid, p_esquema jsonb, p_margen integer, p_detalle jsonb
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  delete from public.vacunas_esquema e
  where e.empresa_id = p_empresa_id
    and not exists (
      select 1 from jsonb_to_recordset(p_esquema) as n (vacuna text, dosis smallint)
      where n.vacuna = e.vacuna and n.dosis = e.dosis
    );

  insert into public.vacunas_esquema (empresa_id, vacuna, dosis, dias_desde_anterior)
  select p_empresa_id, n.vacuna, n.dosis, n.dias
  from jsonb_to_recordset(p_esquema) as n (vacuna text, dosis smallint, dias integer)
  on conflict (empresa_id, vacuna, dosis) do update set dias_desde_anterior = excluded.dias_desde_anterior;

  insert into public.empresa_ajustes (empresa_id, margen_atraso_vacuna_dias, updated_by, updated_at)
  values (p_empresa_id, p_margen, p_admin_id, now())
  on conflict (empresa_id) do update
    set margen_atraso_vacuna_dias = excluded.margen_atraso_vacuna_dias,
        updated_by = excluded.updated_by, updated_at = excluded.updated_at;

  insert into public.audit_log (admin_id, empresa_id, accion, entidad, entidad_id, detalle)
  values (p_admin_id, p_empresa_id, 'vacunas_esquema_actualizado', 'vacunas_esquema', p_empresa_id, p_detalle);
end;
$$;

-- ── Seguridad (igual que las demás) ──────────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array[
    'contratista_revisar_dosis(uuid, uuid, uuid, text, text, text, jsonb)',
    'vacunas_guardar_esquema(uuid, uuid, jsonb, integer, jsonb)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
