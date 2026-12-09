-- 0025 · Panel: trabajadores y contratistas en una sola lista, con su empresa y su fecha de registro.
--
-- La lista principal del panel (`/admin`), sus tarjetas y el CSV de cumplimiento pasan a medir a TODAS las personas
-- de la empresa: cada una con el programa de su audiencia (trabajador → programa de inducción; contratista →
-- programa de ingreso), respetando la versión en la que se inscribió (`programa_inscripciones`, 0016).
--
-- Funciones NUEVAS (no se reemplazan las de 0016): Postgres no deja cambiar las columnas que devuelve una función
-- con `create or replace`, y así el Worker desplegado sigue usando `admin_estado_trabajadores`,
-- `admin_listar_trabajadores` y `admin_resumen` hasta que llegue el código nuevo. Se podrán borrar en una migración
-- posterior (docs/pendientes-admin.md). Mismo modelo de seguridad que las anteriores: SECURITY INVOKER (por
-- defecto), `stable`, `search_path = ''` y EXECUTE solo para `service_role`.
--
-- Completado = certificado del programa de la persona, vigente: no revocado, no archivado y sin vencer (`vence_el`
-- solo lo tienen los certificados de ingreso de contratistas). Misma regla que `estadoTrabajador` en el backend.

-- ── 1. Estado de cada persona ────────────────────────────────────────────────────────────────────────────────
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
  with personas as (
    select
      t.id, t.cedula, t.nombre, t.cargo, t.tipo, t.created_at, t.fecha_expedicion,
      ec.nombre as empresa_contratista,
      -- La versión en la que se inscribió; si aún no, la publicada de su audiencia.
      coalesce(
        ins.programa_id,
        case when t.tipo = 'Contratista' then p_programa_contratistas else p_programa_trabajadores end
      ) as programa_id
    from public.trabajadores t
    -- 0012: `empresa_contratista_id` solo existe con tipo Contratista (check); al trabajador le queda null.
    left join public.empresas_contratistas ec on ec.id = t.empresa_contratista_id
    left join public.programa_inscripciones ins
      on ins.trabajador_id = t.id
     and ins.audiencia = case when t.tipo = 'Contratista' then 'contratista' else 'trabajador' end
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
    c.datos ->> 'fecha',
    coalesce(c.revocado, false),
    case
      when c.id is not null and not c.revocado
           and (c.vence_el is null or c.vence_el >= (now() at time zone 'America/Bogota')::date)
        then 'completado'
      when coalesce(pa.registros, 0) = 0 and coalesce(pv.segundos, 0) = 0 and coalesce(i.todos, 0) = 0
           and ip.id is null and c.id is null
        then 'sin_iniciar'
      else 'en_progreso'
    end
  from personas t
  left join totales tot on tot.programa_id = t.programa_id
  left join principal pr on pr.programa_id = t.programa_id
  left join lateral (
    select count(*) filter (where x.estado = 'completada') as completadas, count(*) as registros
    from public.progreso_actividad x
    where x.trabajador_id = t.id
      and x.actividad_id in (select acts.id from acts where acts.programa_id = t.programa_id)
  ) pa on true
  left join public.progreso_video p on p.trabajador_id = t.id and p.curso_id = pr.curso_id
  left join lateral (
    select sum(v.segundos_vistos) as segundos
    from public.progreso_video v
    where v.trabajador_id = t.id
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
    where x.trabajador_id = t.id and x.curso_id = pr.curso_id
  ) i on true
  left join public.identificaciones_peligros ip on ip.trabajador_id = t.id and ip.curso_id = pr.curso_id
  -- El certificado actual (0021: al renovar, el anterior queda archivado; índice único sobre los no archivados).
  left join public.certificados c
    on c.trabajador_id = t.id and c.programa_id = t.programa_id and c.archivado_at is null
$$;
revoke execute on function public.admin_estado_personas(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_estado_personas(uuid, uuid, uuid) to service_role;

-- ── 2. Lista paginada (búsqueda por nombre o documento, filtros y avance) ────────────────────────────────────
create or replace function public.admin_listar_personas(
  p_empresa_id             uuid,
  p_programa_trabajadores  uuid,
  p_programa_contratistas  uuid,
  p_buscar                 text default null,
  p_estado                 text default null,
  p_tipo                   text default null,
  p_limite                 integer default null,
  p_offset                 integer default 0,
  p_formatos_pendientes    boolean default false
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
  total                   bigint
)
language sql
stable
set search_path = ''
as $$
  select e.*, count(*) over () as total
  from public.admin_estado_personas(p_empresa_id, p_programa_trabajadores, p_programa_contratistas) e
  where (p_buscar is null or position(lower(p_buscar) in lower(e.nombre)) > 0 or position(p_buscar in e.cedula) > 0)
    and (p_estado is null or e.estado = p_estado)
    and (p_tipo is null or e.tipo = p_tipo)
    -- Algún formato digital de la versión del programa de la persona sin enviar.
    and (not coalesce(p_formatos_pendientes, false) or exists (
      select 1
      from public.actividades a
      join public.secciones s on s.id = a.seccion_id
      where s.programa_id = e.programa_id
        and a.formato_id is not null
        and not exists (
          select 1 from public.formatos_respuestas r
          where r.trabajador_id = e.trabajador_id and r.formato_id = a.formato_id
        )
    ))
  order by lower(e.nombre), e.cedula
  limit p_limite
  offset coalesce(p_offset, 0)
$$;
revoke execute on function public.admin_listar_personas(uuid, uuid, uuid, text, text, text, integer, integer, boolean)
  from public, anon, authenticated;
grant execute on function public.admin_listar_personas(uuid, uuid, uuid, text, text, text, integer, integer, boolean)
  to service_role;

-- ── 3. Tarjetas del resumen, una fila por tipo (Trabajador y Contratista, también en cero) ───────────────────
create or replace function public.admin_resumen_personas(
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
    count(e.certificado_codigo),
    count(*) filter (where e.certificado_revocado),
    count(*) filter (where e.sin_fecha_expedicion)
  from (values ('Trabajador'), ('Contratista')) as tipos (tipo)
  left join public.admin_estado_personas(p_empresa_id, p_programa_trabajadores, p_programa_contratistas) e
    on e.tipo = tipos.tipo
  group by tipos.tipo
  order by tipos.tipo = 'Contratista', tipos.tipo
$$;
revoke execute on function public.admin_resumen_personas(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_resumen_personas(uuid, uuid, uuid) to service_role;

-- ── Seguridad (igual que 0001–0024) ──────────────────────────────────────────────────────────────────────────
-- No crea tablas ni toca RLS. El proyecto no da grants automáticos a la Data API: solo `service_role`.
grant select, insert, update, delete on all tables in schema public to service_role;
