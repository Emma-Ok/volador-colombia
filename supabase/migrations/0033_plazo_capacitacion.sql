-- 0033 · Plazo para completar la capacitación (sobre los plazos y la bandeja de la 0032).
--
-- El responsable SST define en Plazos cuántos días tiene una persona para completar su programa desde que se inscribe
-- (`empresa_ajustes.dias_para_completar`; null = sin plazo) y con cuántos días de anticipación se le avisa
-- (`aviso_dias_antes`). Nadie queda bloqueado: puede terminar después del plazo.
--
-- La fecha límite se FIJA en la inscripción (`programa_inscripciones.fecha_limite`), como la versión del programa:
-- cambiar la configuración no mueve la de quien ya está inscrito. La pone el trigger al insertar la inscripción (primera
-- entrada al recorrido o reinducción que abre la tarea diaria). Esta migración NO rellena fechas: las inscripciones que
-- ya existen quedan sin plazo hasta que el admin lo aplique desde Plazos.
--
-- Estado del plazo (una sola definición en SQL, `plazo_personas`; la misma regla pura en
-- `shared/src/plazos/plazoCapacitacion.ts`): completado (sin actividades obligatorias pendientes en su ciclo) gana
-- sobre todo; sin fecha → sin_plazo; hoy (Bogotá) > fecha → vencido; faltan ≤ aviso días → por_vencer; si no,
-- en_tiempo. El día límite cuenta completo.
--
-- Aditiva: el Worker anterior sigue funcionando con ella (la lista conserva su firma). RLS sin cambios. Idempotente.

-- ── 1. Configuración ─────────────────────────────────────────────────────────────────────────────────────────
alter table public.empresa_ajustes
  add column if not exists dias_para_completar integer,
  add column if not exists aviso_dias_antes    integer not null default 3;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'empresa_ajustes_plazo_capacitacion_check'
                 and conrelid = 'public.empresa_ajustes'::regclass) then
    alter table public.empresa_ajustes add constraint empresa_ajustes_plazo_capacitacion_check check (
      (dias_para_completar is null or dias_para_completar between 1 and 365)
      and aviso_dias_antes between 1 and 30
      and (dias_para_completar is null or aviso_dias_antes < dias_para_completar)
    );
  end if;
end $$;
comment on column public.empresa_ajustes.dias_para_completar is
  'Días para completar la capacitación desde la inscripción (null = sin plazo). Solo para inscripciones nuevas.';
comment on column public.empresa_ajustes.aviso_dias_antes is
  'Cuántos días antes de la fecha límite se avisa a la persona.';

-- ── 2. Fecha límite en la inscripción ────────────────────────────────────────────────────────────────────────
alter table public.programa_inscripciones add column if not exists fecha_limite date;
comment on column public.programa_inscripciones.fecha_limite is
  'Último día (Bogotá) para completar el programa. Se fija al inscribir; solo la amplía el responsable SST.';
create index if not exists programa_inscripciones_fecha_limite_idx
  on public.programa_inscripciones (fecha_limite) where fecha_limite is not null;

create or replace function public.programa_inscripciones_fijar_plazo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.fecha_limite is null then
    select (coalesce(new.created_at, now()) at time zone 'America/Bogota')::date + a.dias_para_completar
      into new.fecha_limite
    from public.trabajadores t
    join public.empresa_ajustes a on a.empresa_id = t.empresa_id
    where t.id = new.trabajador_id and a.dias_para_completar is not null;
  end if;
  return new;
end;
$$;
drop trigger if exists programa_inscripciones_fijar_plazo on public.programa_inscripciones;
create trigger programa_inscripciones_fijar_plazo
  before insert on public.programa_inscripciones
  for each row execute function public.programa_inscripciones_fijar_plazo();

-- ── 3. Avisos de la bandeja: dos eventos más ─────────────────────────────────────────────────────────────────
alter table public.avisos_trabajador drop constraint if exists avisos_trabajador_evento_check;
alter table public.avisos_trabajador add constraint avisos_trabajador_evento_check check (evento in (
  'recordatorio_pendientes', 'certificado_por_vencer', 'certificado_vencido', 'plazo_por_vencer', 'plazo_vencido'));

-- ── 4. Estado del plazo de cada persona (inscrita en su ciclo actual) ────────────────────────────────────────
create or replace function public.plazo_personas(p_empresa_id uuid, p_hoy date, p_trabajador_id uuid default null)
returns table (trabajador_id uuid, audiencia text, ciclo integer, fecha_limite date, completado boolean, estado text, dias_restantes integer)
language sql
stable
set search_path = ''
as $$
  with aviso as (
    select coalesce((select a.aviso_dias_antes from public.empresa_ajustes a where a.empresa_id = p_empresa_id), 3) as dias
  )
  select t.id, i.audiencia, i.ciclo, i.fecha_limite, c.completado,
    case
      when c.completado then 'completado'
      when i.fecha_limite is null then 'sin_plazo'
      when p_hoy > i.fecha_limite then 'vencido'
      when i.fecha_limite - p_hoy <= aviso.dias then 'por_vencer'
      else 'en_tiempo'
    end,
    i.fecha_limite - p_hoy
  from public.trabajadores t
  join public.programa_inscripciones i
    on i.trabajador_id = t.id and i.ciclo = t.ciclo
   and i.audiencia = case when t.tipo = 'Contratista' then 'contratista' else 'trabajador' end
  cross join aviso
  cross join lateral (
    select not exists (
      select 1
      from public.actividades a
      join public.secciones s on s.id = a.seccion_id
      where s.programa_id = i.programa_id and a.obligatoria
        and not exists (
          select 1 from public.progreso_actividad pa
          where pa.trabajador_id = t.id and pa.actividad_id = a.id and pa.ciclo = t.ciclo and pa.estado = 'completada'
        )
    ) as completado
  ) c
  where t.empresa_id = p_empresa_id and (p_trabajador_id is null or t.id = p_trabajador_id)
$$;

-- Conteos del resumen del panel (solo personas vigentes).
create or replace function public.admin_resumen_plazos(p_empresa_id uuid)
returns table (por_vencer bigint, vencidos bigint)
language sql
stable
set search_path = ''
as $$
  select count(*) filter (where p.estado = 'por_vencer'), count(*) filter (where p.estado = 'vencido')
  from public.plazo_personas(p_empresa_id, (now() at time zone 'America/Bogota')::date) p
  join public.trabajadores t on t.id = p.trabajador_id and t.vigente
$$;

-- Pendientes vigentes sin fecha límite (las que "Aplicar plazo" alcanzaría).
create or replace function public.plazo_pendientes_sin_fecha(p_empresa_id uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select count(*)::integer
  from public.plazo_personas(p_empresa_id, (now() at time zone 'America/Bogota')::date) p
  join public.trabajadores t on t.id = p.trabajador_id and t.vigente
  where p.estado = 'sin_plazo'
$$;

-- Les fija `p_fecha` a esas mismas inscripciones. Devuelve cuántas cambió.
create or replace function public.plazo_aplicar_pendientes(p_empresa_id uuid, p_fecha date)
returns integer
language sql
set search_path = ''
as $$
  with cambiadas as (
    update public.programa_inscripciones i
    set fecha_limite = p_fecha
    from public.plazo_personas(p_empresa_id, (now() at time zone 'America/Bogota')::date) p
    join public.trabajadores t on t.id = p.trabajador_id and t.vigente
    where p.estado = 'sin_plazo'
      and i.trabajador_id = p.trabajador_id and i.audiencia = p.audiencia and i.ciclo = p.ciclo
      and i.fecha_limite is null
    returning 1
  )
  select count(*)::integer from cambiadas
$$;

-- ── 5. Tarea diaria: a quién avisar hoy (vigentes, por vencer o vencidas, sin el aviso de esa inscripción) ───
-- Clave del aviso: `<evento>:<audiencia>:<ciclo>` (la misma que arma `dominio/tareas.ts`).
create or replace function public.tareas_plazos(p_empresa_id uuid, p_hoy date)
returns table (trabajador_id uuid, nombre text, sede text, tipo text, audiencia text, ciclo integer, programa text,
               fecha_limite date, dias_restantes integer, vencido boolean)
language sql
stable
set search_path = ''
as $$
  select t.id, t.nombre, t.sede, t.tipo, p.audiencia, p.ciclo, concat_ws(' · ', pr.nombre, pr.proyecto),
         p.fecha_limite, p.dias_restantes, p.estado = 'vencido'
  from public.plazo_personas(p_empresa_id, p_hoy) p
  join public.trabajadores t on t.id = p.trabajador_id and t.vigente
  join public.programa_inscripciones i on i.trabajador_id = p.trabajador_id and i.audiencia = p.audiencia and i.ciclo = p.ciclo
  join public.programas pr on pr.id = i.programa_id
  where p.estado in ('por_vencer', 'vencido')
    and not exists (
      select 1 from public.avisos_trabajador a
      where a.trabajador_id = t.id
        and a.clave = case when p.estado = 'vencido' then 'plazo_vencido:' else 'plazo_por_vencer:' end
                      || p.audiencia || ':' || p.ciclo
    )
  order by t.id
$$;

-- ── 6. Lista del panel: `p_estado` admite además `plazo_por_vencer` y `plazo_vencido` (misma firma que la 0032) ─
create or replace function public.admin_listar_personas_ciclo(
  p_empresa_id             uuid,
  p_programa_trabajadores  uuid,
  p_programa_contratistas  uuid,
  p_buscar                 text default null,
  p_estado                 text default null,
  p_tipo                   text default null,
  p_limite                 integer default null,
  p_offset                 integer default 0,
  p_formatos_pendientes    boolean default false,
  p_situacion              text default null
)
returns table (
  trabajador_id           uuid,
  cedula                  text,
  nombre                  text,
  cargo                   text,
  tipo                    text,
  empresa_contratista     text,
  registrado_at           timestamptz,
  sin_fecha_expedicion    boolean,
  programa_id             uuid,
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
  ciclo                   integer,
  certificado_vence_el    date,
  por_vencer              boolean,
  situacion               text,
  fecha_retiro            date,
  motivo_retiro           text,
  es_prueba               boolean,
  total                   bigint
)
language sql
stable
set search_path = ''
as $$
  with plazos as (
    -- Solo se calcula si se filtra por el plazo.
    select p.trabajador_id, p.estado
    from public.plazo_personas(p_empresa_id, (now() at time zone 'America/Bogota')::date) p
    where p_estado in ('plazo_por_vencer', 'plazo_vencido')
  )
  select e.*, t.estado, t.fecha_retiro, t.motivo_retiro, t.es_prueba, count(*) over () as total
  from public.admin_personas_ciclo(p_empresa_id, p_programa_trabajadores, p_programa_contratistas) e
  join public.trabajadores t on t.id = e.trabajador_id
  left join plazos pz on pz.trabajador_id = e.trabajador_id
  where case p_situacion
          when 'retirados' then t.estado = 'retirado'
          when 'prueba' then t.es_prueba
          else t.vigente
        end
    and (p_buscar is null or position(lower(p_buscar) in lower(e.nombre)) > 0 or position(p_buscar in e.cedula) > 0)
    and (p_estado is null or (case p_estado
          when 'por_vencer' then e.por_vencer
          when 'plazo_por_vencer' then pz.estado is not distinct from 'por_vencer'
          when 'plazo_vencido' then pz.estado is not distinct from 'vencido'
          else e.estado = p_estado
        end))
    and (p_tipo is null or e.tipo = p_tipo)
    -- Algún formato digital de la versión del programa de la persona sin enviar (en los ciclos que le cuentan).
    and (not coalesce(p_formatos_pendientes, false) or exists (
      select 1
      from public.actividades a
      join public.secciones s on s.id = a.seccion_id
      where s.programa_id = e.programa_id
        and a.formato_id is not null
        and not exists (
          select 1 from public.formatos_respuestas r
          where r.trabajador_id = e.trabajador_id and r.formato_id = a.formato_id and r.ciclo >= t.ciclo_formatos
        )
    ))
  order by lower(e.nombre), e.cedula
  limit p_limite
  offset coalesce(p_offset, 0)
$$;

-- ── Seguridad (igual que las demás) ──────────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array[
    'programa_inscripciones_fijar_plazo()',
    'plazo_personas(uuid, date, uuid)',
    'admin_resumen_plazos(uuid)',
    'plazo_pendientes_sin_fecha(uuid)',
    'plazo_aplicar_pendientes(uuid, date)',
    'tareas_plazos(uuid, date)',
    'admin_listar_personas_ciclo(uuid, uuid, uuid, text, text, text, integer, integer, boolean, text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
grant select, insert, update, delete on all tables in schema public to service_role;
