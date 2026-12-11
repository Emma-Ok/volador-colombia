-- 0032 · Ciclos de inducción, vencimiento del certificado, recordatorios y bandeja del trabajador.
--
-- **Ciclo**: cada vuelta de la persona por su programa. Todo lo que ya existe es el ciclo 1; la reinducción abre el
-- siguiente. La evidencia (video, intentos, peligros, formatos, avance, certificado, inscripción y versión de la
-- evaluación) lleva su `ciclo` y las claves únicas lo incluyen: lo del año pasado se conserva intacto, no cuenta en
-- la vuelta nueva y no puede emitir otro certificado.
-- `trabajadores.ciclo` es el ciclo actual; `trabajadores.ciclo_formatos`, desde cuál cuentan los formatos firmados
-- (si la empresa decide no volver a firmarlos, sigue en el anterior). Única definición: no repetir la regla.
--
-- **Vencimiento**: los certificados nuevos llevan `vence_el`. Los ya emitidos son inmutables: su vencimiento (12 meses
-- desde la emisión) va aparte, en `certificado_vencimientos`. El vigente es siempre `coalesce(vence_el, ese)`.
--
-- **Tareas diarias** (cron del Worker `volador-api`): `tareas_vencimientos`, `tareas_recordatorios` (a quién avisar) y
-- `reinducciones_abrir` (abre el ciclo siguiente). `avisos_trabajador` es la bandeja de la persona; su `clave` y la de
-- `notificaciones` hacen que repetir la tarea no duplique avisos.
--
-- ⚠ Cambia claves únicas que usa el Worker (`on conflict`): en QA y producción esta migración y `volador-api` salen
-- juntos (docs/recordatorios-vencimiento.md).
--
-- RLS sin políticas (deny-all para anon/authenticated): solo el backend con la service role. Idempotente.

-- ── 1. Ciclo en la persona y en su evidencia ─────────────────────────────────────────────────────────────────
alter table public.trabajadores
  add column if not exists ciclo          integer not null default 1,
  add column if not exists ciclo_formatos integer not null default 1;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'trabajadores_ciclo_check' and conrelid = 'public.trabajadores'::regclass) then
    alter table public.trabajadores add constraint trabajadores_ciclo_check
      check (ciclo >= 1 and ciclo_formatos between 1 and ciclo);
  end if;
end $$;
comment on column public.trabajadores.ciclo is
  'Ciclo actual de inducción: 1 la primera vez; la reinducción (reinducciones_abrir) lo aumenta.';
comment on column public.trabajadores.ciclo_formatos is
  'Los formatos firmados cuentan desde este ciclo (igual a `ciclo` si en la reinducción se vuelven a firmar).';

do $$
declare
  t text;
begin
  foreach t in array array[
    'progreso_video', 'intentos', 'identificaciones_peligros', 'formatos_respuestas', 'progreso_actividad',
    'programa_inscripciones', 'evaluacion_asignaciones', 'certificados'
  ] loop
    execute format('alter table public.%I add column if not exists ciclo integer not null default 1', t);
    if not exists (select 1 from pg_constraint where conname = t || '_ciclo_check' and conrelid = ('public.' || t)::regclass) then
      execute format('alter table public.%I add constraint %I check (ciclo >= 1)', t, t || '_ciclo_check');
    end if;
  end loop;
end $$;

-- Claves únicas: las mismas de antes, por ciclo. Primero la nueva y luego se quita la anterior.
create unique index if not exists progreso_video_trabajador_curso_ciclo_key
  on public.progreso_video (trabajador_id, curso_id, ciclo);
alter table public.progreso_video drop constraint if exists progreso_video_trabajador_id_curso_id_key;

create unique index if not exists identificaciones_peligros_trabajador_curso_ciclo_key
  on public.identificaciones_peligros (trabajador_id, curso_id, ciclo);
alter table public.identificaciones_peligros drop constraint if exists identificaciones_peligros_trabajador_id_curso_id_key;

create unique index if not exists formatos_respuestas_trabajador_formato_ciclo_key
  on public.formatos_respuestas (trabajador_id, formato_id, ciclo);
alter table public.formatos_respuestas drop constraint if exists formatos_respuestas_trabajador_id_formato_id_key;

create unique index if not exists progreso_actividad_trabajador_actividad_ciclo_key
  on public.progreso_actividad (trabajador_id, actividad_id, ciclo);
alter table public.progreso_actividad drop constraint if exists progreso_actividad_trabajador_id_actividad_id_key;

create unique index if not exists intentos_uno_abierto_ciclo_idx
  on public.intentos (trabajador_id, curso_id, ciclo) where finalizado_at is null and not archivado;
drop index if exists public.intentos_uno_abierto_idx;

create unique index if not exists certificados_trabajador_programa_ciclo_idx
  on public.certificados (trabajador_id, programa_id, ciclo) where programa_id is not null and archivado_at is null;
drop index if exists public.certificados_trabajador_programa_idx;

-- Llaves primarias de la inscripción y de la versión de la evaluación: una por ciclo.
do $$ begin
  if (select cardinality(conkey) from pg_constraint
      where conname = 'programa_inscripciones_pkey' and conrelid = 'public.programa_inscripciones'::regclass) = 2 then
    alter table public.programa_inscripciones
      drop constraint programa_inscripciones_pkey,
      add constraint programa_inscripciones_pkey primary key (trabajador_id, audiencia, ciclo);
  end if;
  if (select cardinality(conkey) from pg_constraint
      where conname = 'evaluacion_asignaciones_pkey' and conrelid = 'public.evaluacion_asignaciones'::regclass) = 2 then
    alter table public.evaluacion_asignaciones
      drop constraint evaluacion_asignaciones_pkey,
      add constraint evaluacion_asignaciones_pkey primary key (trabajador_id, curso_id, ciclo);
  end if;
end $$;

-- El certificado emitido tampoco cambia de ciclo (lo demás, igual que en 0021).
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
     or new.vence_el is distinct from old.vence_el
     or new.ciclo is distinct from old.ciclo
     or new.datos is distinct from old.datos then
    raise exception 'Un certificado emitido es inmutable (solo cambian pdf_path, la revocación y el archivo).'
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
  if old.archivado_at is not null and new.archivado_at is distinct from old.archivado_at then
    raise exception 'Un certificado archivado no se puede desarchivar.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- ── 2. Vencimiento de los certificados emitidos sin fecha ────────────────────────────────────────────────────
create table if not exists public.certificado_vencimientos (
  certificado_id uuid primary key references public.certificados (id) on delete cascade,
  -- Último día de vigencia.
  vence_el       date not null,
  created_at     timestamptz not null default now()
);
alter table public.certificado_vencimientos enable row level security;
comment on table public.certificado_vencimientos is
  'Vencimiento de los certificados emitidos sin `vence_el` (inmutables): 12 meses desde la emisión. No cambia con la configuración.';

-- 12 meses desde la emisión, menos un día (misma cuenta que `venceTras` del backend). Idempotente: no pisa los que ya
-- están. La corre esta migración y, por si un Worker anterior emitió alguno sin fecha, la tarea diaria.
create or replace function public.certificados_fijar_vencimiento()
returns integer
language sql
set search_path = ''
as $$
  with nuevos as (
    insert into public.certificado_vencimientos (certificado_id, vence_el)
    select c.id, (((c.datos ->> 'fecha')::date + interval '12 months')::date - 1)
    from public.certificados c
    where c.vence_el is null
    on conflict (certificado_id) do nothing
    returning 1
  )
  select count(*)::integer from nuevos
$$;
select public.certificados_fijar_vencimiento();

-- ── 3. Plazos de la empresa ──────────────────────────────────────────────────────────────────────────────────
-- Los días sin avance siguen en la regla `inscripcion_estancada` (`parametros.dias`): un solo lugar.
alter table public.empresa_ajustes
  add column if not exists recordatorio_cada_dias       integer not null default 7,
  add column if not exists certificado_vigencia_meses   integer not null default 12,
  add column if not exists aviso_vencimiento_dias       integer not null default 30,
  add column if not exists reinduccion_refirma_formatos boolean not null default true;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'empresa_ajustes_plazos_check' and conrelid = 'public.empresa_ajustes'::regclass) then
    alter table public.empresa_ajustes add constraint empresa_ajustes_plazos_check check (
      recordatorio_cada_dias between 1 and 90
      and certificado_vigencia_meses between 1 and 60
      and aviso_vencimiento_dias between 1 and 180
    );
  end if;
end $$;

-- ── 4. Bandeja del trabajador (y del contratista) ────────────────────────────────────────────────────────────
create table if not exists public.avisos_trabajador (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresas (id) on delete cascade,
  trabajador_id uuid not null references public.trabajadores (id) on delete cascade,
  evento        text not null check (evento in ('recordatorio_pendientes', 'certificado_por_vencer', 'certificado_vencido')),
  -- Evita repetir el aviso: `<evento>:<día>` en los recordatorios, `<evento>:<certificado>` en los vencimientos.
  clave         text not null check (char_length(clave) between 1 and 120),
  -- Día (Bogotá) en que se generó.
  dia           date not null,
  titulo        text not null check (btrim(titulo) <> '' and char_length(titulo) <= 300),
  mensaje       text not null check (btrim(mensaje) <> '' and char_length(mensaje) <= 1000),
  -- Solo rutas internas del recorrido.
  enlace        text check (enlace is null or enlace ~ '^/(sst|contratistas)(/[A-Za-z0-9/_-]*)?$'),
  leido_en      timestamptz,
  creado_en     timestamptz not null default now(),
  constraint avisos_trabajador_clave_key unique (trabajador_id, clave)
);
create index if not exists avisos_trabajador_creado_idx on public.avisos_trabajador (trabajador_id, creado_en desc);
create index if not exists avisos_trabajador_empresa_idx on public.avisos_trabajador (empresa_id);
alter table public.avisos_trabajador enable row level security;
comment on table public.avisos_trabajador is 'Bandeja de la persona en el portal (0032): texto ya armado, sin datos de salud.';

-- ── 5. Notificaciones del panel: dos eventos más y clave para no repetir ─────────────────────────────────────
alter table public.notificaciones add column if not exists clave text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'notificaciones_admin_clave_key' and conrelid = 'public.notificaciones'::regclass) then
    -- Las que no llevan clave (null) no chocan entre sí.
    alter table public.notificaciones add constraint notificaciones_admin_clave_key unique (admin_id, clave);
  end if;
end $$;

alter table public.notificacion_reglas drop constraint if exists notificacion_reglas_evento_check;
alter table public.notificacion_reglas add constraint notificacion_reglas_evento_check check (evento in (
  'reporte_riesgo_nuevo', 'evaluacion_reprobada_max_intentos', 'certificado_emitido', 'formato_firmado',
  'inscripcion_estancada', 'reporte_condicion_nuevo', 'certificado_por_vencer', 'certificado_vencido'));
alter table public.notificaciones drop constraint if exists notificaciones_evento_check;
alter table public.notificaciones add constraint notificaciones_evento_check check (evento in (
  'reporte_riesgo_nuevo', 'evaluacion_reprobada_max_intentos', 'certificado_emitido', 'formato_firmado',
  'inscripcion_estancada', 'reporte_condicion_nuevo', 'certificado_por_vencer', 'certificado_vencido',
  'certificado_sin_imagen'));

-- Misma función de la 0029 con dos reglas más (no pisa las que ya existen).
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
     '{}'::jsonb),
    (p_empresa_id, 'certificado_por_vencer', true, 'media',
     'Certificado por vencer: {nombre}',
     'El certificado de {nombre} ({sede}) en {programa} vence el {vence}.',
     '{}'::jsonb),
    (p_empresa_id, 'certificado_vencido', true, 'alta',
     'Certificado vencido: {nombre}',
     'El certificado de {nombre} ({sede}) en {programa} venció el {vence}. Debe renovarlo.',
     '{}'::jsonb)
  on conflict (empresa_id, evento) do nothing;
$$;
select public.notificacion_reglas_por_defecto(e.id) from public.empresas e;

-- ── 6. Estado de cada persona, con su ciclo y el vencimiento ─────────────────────────────────────────────────
-- Reemplaza a `admin_estado_personas` (0025) en el panel. `vencido`: su último certificado venció y aún no tiene el
-- del ciclo nuevo (el avance que se muestra es el de la reinducción). `por_vencer`: completado y dentro del aviso.
create or replace function public.admin_personas_ciclo(
  p_empresa_id             uuid,
  p_programa_trabajadores  uuid,
  p_programa_contratistas  uuid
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
  por_vencer              boolean
)
language sql
stable
set search_path = ''
as $$
  with hoy as (
    select (now() at time zone 'America/Bogota')::date as dia,
           coalesce((select a.aviso_vencimiento_dias from public.empresa_ajustes a where a.empresa_id = p_empresa_id), 30) as aviso
  ),
  personas as (
    select
      t.id, t.cedula, t.nombre, t.cargo, t.tipo, t.created_at, t.fecha_expedicion, t.ciclo, aud.audiencia,
      ec.nombre as empresa_contratista,
      -- La versión en la que se inscribió en este ciclo; si aún no, la publicada de su audiencia.
      coalesce(
        ins.programa_id,
        case when t.tipo = 'Contratista' then p_programa_contratistas else p_programa_trabajadores end
      ) as programa_id
    from public.trabajadores t
    cross join lateral (select case when t.tipo = 'Contratista' then 'contratista' else 'trabajador' end as audiencia) aud
    left join public.empresas_contratistas ec on ec.id = t.empresa_contratista_id
    left join public.programa_inscripciones ins
      on ins.trabajador_id = t.id and ins.audiencia = aud.audiencia and ins.ciclo = t.ciclo
    where t.empresa_id = p_empresa_id and t.tipo in ('Trabajador', 'Contratista')
  ),
  acts as (
    select s.programa_id, a.id, a.tipo, a.curso_id, a.config, s.orden as seccion_orden, a.orden
    from public.actividades a
    join public.secciones s on s.id = a.seccion_id
    where s.programa_id in (select distinct personas.programa_id from personas)
  ),
  principal as (
    select distinct on (acts.programa_id) acts.programa_id, acts.curso_id
    from acts
    where acts.tipo = 'evaluacion' or (acts.tipo = 'modulo' and (acts.config ->> 'evaluacion')::boolean)
    order by acts.programa_id, acts.seccion_orden, acts.orden
  ),
  totales as (
    select acts.programa_id, count(*) as total from acts group by acts.programa_id
  )
  select
    t.id,
    t.cedula,
    t.nombre,
    t.cargo,
    t.tipo,
    t.empresa_contratista,
    t.created_at,
    t.fecha_expedicion is null,
    t.programa_id,
    coalesce(pa.completadas, 0)::integer,
    coalesce(tot.total, 0)::integer,
    coalesce(p.porcentaje, 0),
    p.completado_at is not null,
    coalesce(i.usados, 0)::integer,
    i.mejor,
    i.total_mejor,
    ip.id is not null,
    c.codigo,
    c.fecha,
    coalesce(c.revocado, false),
    e.estado,
    t.ciclo,
    c.vence,
    e.estado = 'completado' and coalesce(c.vence <= hoy.dia + hoy.aviso, false)
  from personas t
  cross join hoy
  left join totales tot on tot.programa_id = t.programa_id
  left join principal pr on pr.programa_id = t.programa_id
  left join lateral (
    select count(*) filter (where x.estado = 'completada') as completadas, count(*) as registros
    from public.progreso_actividad x
    where x.trabajador_id = t.id and x.ciclo = t.ciclo
      and x.actividad_id in (select acts.id from acts where acts.programa_id = t.programa_id)
  ) pa on true
  left join public.progreso_video p on p.trabajador_id = t.id and p.curso_id = pr.curso_id and p.ciclo = t.ciclo
  left join lateral (
    select sum(v.segundos_vistos) as segundos
    from public.progreso_video v
    where v.trabajador_id = t.id and v.ciclo = t.ciclo
      and v.curso_id in (select acts.curso_id from acts where acts.programa_id = t.programa_id and acts.curso_id is not null)
  ) pv on true
  left join lateral (
    select
      -- Intentos que cuentan para el límite: cerrados y no archivados.
      count(*) filter (where not x.archivado and x.finalizado_at is not null) as usados,
      count(*) as todos,
      max(x.puntaje) as mejor,
      (array_agg(x.total order by x.puntaje desc nulls last))[1] as total_mejor
    from public.intentos x
    where x.trabajador_id = t.id and x.curso_id = pr.curso_id and x.ciclo = t.ciclo
  ) i on true
  left join public.identificaciones_peligros ip
    on ip.trabajador_id = t.id and ip.curso_id = pr.curso_id and ip.ciclo = t.ciclo
  -- El del ciclo actual o, mientras no lo tenga, el último de los anteriores.
  left join lateral (
    select x.id, x.codigo, x.datos ->> 'fecha' as fecha, x.revocado, x.ciclo, coalesce(x.vence_el, v.vence_el) as vence
    from public.certificados x
    join public.programas px on px.id = x.programa_id and px.audiencia = t.audiencia
    left join public.certificado_vencimientos v on v.certificado_id = x.id
    where x.trabajador_id = t.id and x.archivado_at is null
      and (x.ciclo < t.ciclo or (x.ciclo = t.ciclo and x.programa_id = t.programa_id))
    order by x.ciclo desc, x.emitido_at desc
    limit 1
  ) c on true
  cross join lateral (
    select case
      when c.id is not null and not c.revocado and c.ciclo = t.ciclo and coalesce(c.vence >= hoy.dia, true) then 'completado'
      when c.id is not null and not c.revocado and c.vence < hoy.dia then 'vencido'
      when coalesce(pa.registros, 0) = 0 and coalesce(pv.segundos, 0) = 0 and coalesce(i.todos, 0) = 0
           and ip.id is null and c.id is null
        then 'sin_iniciar'
      else 'en_progreso'
    end as estado
  ) e
$$;

-- La de 0025 (la usan las listas anteriores) sale de la nueva: una sola definición. `vencido` no existía allí.
create or replace function public.admin_estado_personas(
  p_empresa_id             uuid,
  p_programa_trabajadores  uuid,
  p_programa_contratistas  uuid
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
  estado                  text
)
language sql
stable
set search_path = ''
as $$
  select
    p.trabajador_id, p.cedula, p.nombre, p.cargo, p.tipo, p.empresa_contratista, p.registrado_at, p.sin_fecha_expedicion,
    p.programa_id, p.actividades_completadas, p.actividades_total, p.porcentaje_video, p.video_completado,
    p.intentos_usados, p.mejor_puntaje, p.total_preguntas, p.peligros, p.certificado_codigo, p.certificado_fecha,
    p.certificado_revocado, case p.estado when 'vencido' then 'en_progreso' else p.estado end
  from public.admin_personas_ciclo(p_empresa_id, p_programa_trabajadores, p_programa_contratistas) p
$$;

-- Lista paginada. `p_estado` admite además `por_vencer`; `p_situacion` como en 0031.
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
  select e.*, t.estado, t.fecha_retiro, t.motivo_retiro, t.es_prueba, count(*) over () as total
  from public.admin_personas_ciclo(p_empresa_id, p_programa_trabajadores, p_programa_contratistas) e
  join public.trabajadores t on t.id = e.trabajador_id
  where case p_situacion
          when 'retirados' then t.estado = 'retirado'
          when 'prueba' then t.es_prueba
          else t.vigente
        end
    and (p_buscar is null or position(lower(p_buscar) in lower(e.nombre)) > 0 or position(p_buscar in e.cedula) > 0)
    and (p_estado is null or (case when p_estado = 'por_vencer' then e.por_vencer else e.estado = p_estado end))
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

-- Tarjetas del resumen, una fila por tipo (también en cero), solo vigentes.
create or replace function public.admin_resumen_personas_ciclo(
  p_empresa_id             uuid,
  p_programa_trabajadores  uuid,
  p_programa_contratistas  uuid
)
returns table (
  tipo                   text,
  personas               bigint,
  completados            bigint,
  en_progreso            bigint,
  sin_iniciar            bigint,
  vencidos               bigint,
  por_vencer             bigint,
  certificados_emitidos  bigint,
  certificados_revocados bigint,
  sin_fecha_expedicion   bigint
)
language sql
stable
set search_path = ''
as $$
  select
    tipos.tipo,
    count(e.trabajador_id),
    count(*) filter (where e.estado = 'completado'),
    count(*) filter (where e.estado = 'en_progreso'),
    count(*) filter (where e.estado = 'sin_iniciar'),
    count(*) filter (where e.estado = 'vencido'),
    count(*) filter (where e.por_vencer),
    count(e.certificado_codigo),
    count(*) filter (where e.certificado_revocado),
    count(*) filter (where e.sin_fecha_expedicion)
  from (values ('Trabajador'), ('Contratista')) as tipos (tipo)
  left join (
    select p.*
    from public.admin_personas_ciclo(p_empresa_id, p_programa_trabajadores, p_programa_contratistas) p
    join public.trabajadores t on t.id = p.trabajador_id and t.vigente
  ) e on e.tipo = tipos.tipo
  group by tipos.tipo
  order by tipos.tipo = 'Contratista', tipos.tipo
$$;

-- ── 7. Tareas diarias ────────────────────────────────────────────────────────────────────────────────────────
-- Certificados (del ciclo actual de personas vigentes) vencidos o que vencen en `p_dias_aviso` días, sin avisar aún.
create or replace function public.tareas_vencimientos(p_empresa_id uuid, p_hoy date, p_dias_aviso integer)
returns table (trabajador_id uuid, nombre text, sede text, tipo text, certificado_id uuid, programa text, vence_el date, vencido boolean)
language sql
stable
set search_path = ''
as $$
  select t.id, t.nombre, t.sede, t.tipo, c.id, c.datos ->> 'curso', f.vence, f.vence < p_hoy
  from public.trabajadores t
  join public.certificados c on c.trabajador_id = t.id and c.ciclo = t.ciclo and not c.revocado and c.archivado_at is null
  join public.programas p
    on p.id = c.programa_id and p.audiencia = case when t.tipo = 'Contratista' then 'contratista' else 'trabajador' end
  left join public.certificado_vencimientos v on v.certificado_id = c.id
  cross join lateral (select coalesce(c.vence_el, v.vence_el) as vence) f
  where t.empresa_id = p_empresa_id and t.vigente and f.vence <= p_hoy + p_dias_aviso
    and not exists (
      select 1 from public.avisos_trabajador a
      where a.trabajador_id = t.id
        and a.clave = case when f.vence < p_hoy then 'certificado_vencido:' else 'certificado_por_vencer:' end || c.id
    )
  order by t.id
$$;

-- Personas vigentes con actividades obligatorias sin completar y `p_dias` o más sin avanzar. Se repite cada `p_cada`
-- días mientras no avancen (un avance reinicia la cuenta). Quien ya hizo su parte (p. ej. un contratista que espera
-- la revisión de SST) no tiene pendientes.
create or replace function public.tareas_recordatorios(p_empresa_id uuid, p_hoy date, p_dias integer, p_cada integer)
returns table (trabajador_id uuid, nombre text, sede text, tipo text, programa text, dias integer)
language sql
stable
set search_path = ''
as $$
  with publicados as (
    select
      (select p.id from public.programas p
       where p.empresa_id = p_empresa_id and p.audiencia = 'trabajador' and p.estado = 'publicado') as trabajadores,
      (select p.id from public.programas p
       where p.empresa_id = p_empresa_id and p.audiencia = 'contratista' and p.estado = 'publicado') as contratistas
  ),
  personas as (
    select t.id, t.nombre, t.sede, t.tipo, t.ciclo, e.programa_id,
      greatest(
        t.created_at,
        (select max(x.created_at) from public.programa_inscripciones x where x.trabajador_id = t.id and x.ciclo = t.ciclo),
        (select max(x.updated_at) from public.progreso_actividad x where x.trabajador_id = t.id and x.ciclo = t.ciclo),
        (select max(x.updated_at) from public.progreso_video x where x.trabajador_id = t.id and x.ciclo = t.ciclo),
        (select max(greatest(x.iniciado_at, x.finalizado_at)) from public.intentos x
         where x.trabajador_id = t.id and x.ciclo = t.ciclo),
        (select max(x.created_at) from public.identificaciones_peligros x where x.trabajador_id = t.id and x.ciclo = t.ciclo),
        (select max(x.enviado_at) from public.formatos_respuestas x where x.trabajador_id = t.id and x.ciclo = t.ciclo),
        (select max(x.updated_at) from public.contratista_requisitos x where x.trabajador_id = t.id)
      ) as ultimo_avance
    from publicados
    cross join lateral public.admin_personas_ciclo(p_empresa_id, publicados.trabajadores, publicados.contratistas) e
    join public.trabajadores t on t.id = e.trabajador_id and t.vigente
    where e.estado <> 'completado' and e.programa_id is not null
  )
  select x.id, x.nombre, x.sede, x.tipo, concat_ws(' · ', p.nombre, p.proyecto),
         p_hoy - (x.ultimo_avance at time zone 'America/Bogota')::date
  from personas x
  join public.programas p on p.id = x.programa_id
  where p_hoy - (x.ultimo_avance at time zone 'America/Bogota')::date >= p_dias
    and exists (
      select 1
      from public.actividades a
      join public.secciones s on s.id = a.seccion_id
      where s.programa_id = x.programa_id and a.obligatoria
        and not exists (
          select 1 from public.progreso_actividad pa
          where pa.trabajador_id = x.id and pa.actividad_id = a.id and pa.ciclo = x.ciclo and pa.estado = 'completada'
        )
    )
    and not exists (
      select 1 from public.avisos_trabajador v
      where v.trabajador_id = x.id and v.evento = 'recordatorio_pendientes'
        and v.creado_en > x.ultimo_avance and v.dia > p_hoy - p_cada
    )
  order by x.id
$$;

-- Abre la reinducción de los trabajadores vigentes con el certificado vencido: ciclo siguiente, inscrito en la versión
-- publicada. No toca el certificado ni ninguna evidencia anterior. Los contratistas no (su renovación la revisa SST).
-- Una sola transacción y con bloqueo de fila: dos ejecuciones a la vez no abren dos ciclos.
create or replace function public.reinducciones_abrir(p_empresa_id uuid, p_hoy date)
returns table (trabajador_id uuid, ciclo integer, programa_id uuid)
language sql
set search_path = ''
as $$
  with publicado as (
    select p.id from public.programas p
    where p.empresa_id = p_empresa_id and p.audiencia = 'trabajador' and p.estado = 'publicado'
  ),
  vencidos as (
    select t.id
    from public.trabajadores t
    where t.empresa_id = p_empresa_id and t.vigente and t.tipo = 'Trabajador'
      and exists (select 1 from publicado)
      and exists (
        select 1
        from public.certificados c
        join public.programas pc on pc.id = c.programa_id and pc.audiencia = 'trabajador'
        left join public.certificado_vencimientos v on v.certificado_id = c.id
        where c.trabajador_id = t.id and c.ciclo = t.ciclo and not c.revocado and c.archivado_at is null
          and coalesce(c.vence_el, v.vence_el) < p_hoy
      )
    for update of t
  ),
  abiertos as (
    update public.trabajadores t
    set ciclo = t.ciclo + 1,
        ciclo_formatos = case
          when coalesce((select a.reinduccion_refirma_formatos from public.empresa_ajustes a where a.empresa_id = p_empresa_id), true)
            then t.ciclo + 1
          else t.ciclo_formatos
        end
    from vencidos
    where t.id = vencidos.id
    returning t.id, t.ciclo
  )
  insert into public.programa_inscripciones (trabajador_id, audiencia, ciclo, programa_id)
  select abiertos.id, 'trabajador', abiertos.ciclo, publicado.id
  from abiertos cross join publicado
  returning programa_inscripciones.trabajador_id, programa_inscripciones.ciclo, programa_inscripciones.programa_id
$$;

-- ── Seguridad (igual que las demás) ──────────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array[
    'certificados_fijar_vencimiento()',
    'admin_personas_ciclo(uuid, uuid, uuid)',
    'admin_listar_personas_ciclo(uuid, uuid, uuid, text, text, text, integer, integer, boolean, text)',
    'admin_resumen_personas_ciclo(uuid, uuid, uuid)',
    'tareas_vencimientos(uuid, date, integer)',
    'tareas_recordatorios(uuid, date, integer, integer)',
    'reinducciones_abrir(uuid, date)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
revoke all on public.certificado_vencimientos, public.avisos_trabajador from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
