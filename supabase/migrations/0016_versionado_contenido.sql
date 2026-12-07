-- 0016 · Versionado del contenido: evaluaciones y programas (con sus requisitos de documentos).
--
-- Cada pieza tiene versiones `borrador | publicado | archivado`, con una sola publicada (y un solo borrador) a la
-- vez. Editar algo publicado crea un borrador nuevo (copia); publicar archiva la versión anterior. Lo decide el
-- backend (`contenidoService`); la base garantiza la unicidad y la integridad de las referencias.
--
-- 1. Evaluaciones: `evaluacion_versiones` (una pieza por curso) con la configuración que antes vivía en `cursos`
--    (preguntas por intento, nota mínima, intentos, orden fijo) + `modo_nota` (puntaje o número de aciertos). Las
--    preguntas y los intentos apuntan a su versión. La versión 1 publicada es el contenido actual.
-- 2. Programas: cada fila de `programas` es una versión de la pieza (empresa + audiencia): `estado`, `version`, y
--    `activo` pasa a ser `estado = 'publicado'` (columna generada). Las secciones y actividades son de la versión;
--    los requisitos de documentos del contratista viven en sus actividades `documento`, así que se versionan con
--    el programa. `actividades.clave` identifica la misma actividad en todas las versiones (panel y exportación).
--    El programa activo actual es la versión 1; los anteriores quedan archivados (versión 0, -1…).
-- 3. Quien ya empezó termina con su versión: `programa_inscripciones` (versión del programa de cada trabajador) y
--    `evaluacion_asignaciones` (versión de cada evaluación). Se crean al entrar al recorrido; los nuevos toman la
--    publicada. Se inscribe en la versión 1 a todos los que ya tienen avance.
-- 4. Los envíos de formatos guardan la versión del programa (`formatos_respuestas.programa_id`); el avance va por
--    actividad (de una versión) y los certificados ya guardan su programa (versión) y su snapshot inmutable.
-- 5. El panel mide a cada trabajador con su propia versión (`admin_estado_trabajadores`, misma firma).
--
-- Seguridad igual que 0001–0015: RLS sin políticas, privilegios solo para service_role.

-- ── 1. Evaluaciones ──────────────────────────────────────────────────────────────────────────────────────────
create table public.evaluacion_versiones (
  id                    uuid primary key default gen_random_uuid(),
  curso_id              uuid not null references public.cursos (id) on delete restrict,
  version               integer not null check (version > 0),
  estado                text not null default 'borrador' check (estado in ('borrador', 'publicado', 'archivado')),
  preguntas_por_intento integer not null check (preguntas_por_intento between 1 and 100),
  nota_minima           integer not null check (nota_minima between 1 and 10000),
  -- puntaje: suma de los puntos de las correctas; aciertos: número de respuestas correctas.
  modo_nota             text not null default 'puntaje' check (modo_nota in ('puntaje', 'aciertos')),
  max_intentos          integer not null check (max_intentos between 1 and 20),
  orden_fijo            boolean not null default false,
  basada_en             uuid references public.evaluacion_versiones (id) on delete restrict,
  creado_por            uuid references public.admins (id) on delete set null,
  publicado_por         uuid references public.admins (id) on delete set null,
  publicado_at          timestamptz,
  archivado_at          timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (curso_id, version),
  -- Destino de las FK compuestas (versión + curso) de preguntas, intentos y asignaciones.
  unique (id, curso_id),
  constraint evaluacion_versiones_publicada_con_fecha check (estado = 'borrador' or publicado_at is not null)
);
alter table public.evaluacion_versiones enable row level security;
create unique index evaluacion_versiones_una_publicada_idx on public.evaluacion_versiones (curso_id) where estado = 'publicado';
create unique index evaluacion_versiones_un_borrador_idx on public.evaluacion_versiones (curso_id) where estado = 'borrador';
create index evaluacion_versiones_basada_en_idx on public.evaluacion_versiones (basada_en);
create index evaluacion_versiones_creado_por_idx on public.evaluacion_versiones (creado_por);
create index evaluacion_versiones_publicado_por_idx on public.evaluacion_versiones (publicado_por);
comment on table public.evaluacion_versiones is
  'Versiones de la evaluación de cada curso (0016): borrador → publicado → archivado. Una publicada por curso.';

-- Versión 1 publicada = la configuración actual de cada curso.
insert into public.evaluacion_versiones
  (curso_id, version, estado, preguntas_por_intento, nota_minima, modo_nota, max_intentos, orden_fijo, publicado_at, created_at)
select c.id, 1, 'publicado', c.preguntas_por_intento, c.nota_minima, 'puntaje', c.max_intentos, c.orden_fijo, c.created_at, c.created_at
from public.cursos c;

alter table public.preguntas add column version_id uuid;
update public.preguntas p set version_id = v.id
from public.evaluacion_versiones v
where v.curso_id = p.curso_id and v.version = 1;
alter table public.preguntas
  alter column version_id set not null,
  add constraint preguntas_version_fk foreign key (version_id, curso_id)
    references public.evaluacion_versiones (id, curso_id) on delete restrict;
create index preguntas_version_idx on public.preguntas (version_id, curso_id);

alter table public.intentos add column version_id uuid;
update public.intentos i set version_id = v.id
from public.evaluacion_versiones v
where v.curso_id = i.curso_id and v.version = 1;
alter table public.intentos
  alter column version_id set not null,
  add constraint intentos_version_fk foreign key (version_id, curso_id)
    references public.evaluacion_versiones (id, curso_id) on delete restrict;
create index intentos_version_idx on public.intentos (version_id, curso_id);

-- La configuración de la evaluación ya no vive en el curso (una sola fuente de verdad: la versión).
alter table public.cursos
  drop column preguntas_por_intento,
  drop column nota_minima,
  drop column max_intentos,
  drop column orden_fijo;
-- Un curso nuevo puede no tener video propio: el módulo le asigna uno (0017).
alter table public.cursos
  alter column video_url drop not null,
  alter column duracion_seg drop not null;

-- ── 2. Programas ─────────────────────────────────────────────────────────────────────────────────────────────
alter table public.programas
  add column estado        text not null default 'borrador' check (estado in ('borrador', 'publicado', 'archivado')),
  add column version       integer,
  add column basado_en     uuid references public.programas (id) on delete restrict,
  add column creado_por    uuid references public.admins (id) on delete set null,
  add column publicado_por uuid references public.admins (id) on delete set null,
  add column publicado_at  timestamptz,
  add column archivado_at  timestamptz,
  add column updated_at    timestamptz not null default now();

-- El activo es la versión 1 publicada; los anteriores, archivados como 0, -1… (del más reciente al más antiguo).
update public.programas p set estado = 'publicado', publicado_at = p.created_at, version = 1
where p.activo;
update public.programas p set
  estado = 'archivado',
  publicado_at = p.created_at,
  archivado_at = p.created_at,
  version = n.anterior
from (
  select x.id, 1 - row_number() over (partition by x.empresa_id, x.audiencia order by x.created_at desc) as anterior
  from public.programas x
  where not x.activo
) n
where n.id = p.id;

alter table public.programas
  alter column version set not null,
  add constraint programas_publicado_con_fecha check (estado = 'borrador' or publicado_at is not null),
  add constraint programas_id_audiencia_key unique (id, audiencia),
  add constraint programas_version_key unique (empresa_id, audiencia, version);

-- `activo` = la versión publicada (lectura compatible con lo anterior; ya no se escribe).
drop index public.programas_un_activo_idx;
alter table public.programas drop column activo;
alter table public.programas add column activo boolean generated always as (estado = 'publicado') stored;
create unique index programas_una_publicada_idx on public.programas (empresa_id, audiencia) where estado = 'publicado';
create unique index programas_un_borrador_idx on public.programas (empresa_id, audiencia) where estado = 'borrador';
create index programas_basado_en_idx on public.programas (basado_en);
create index programas_creado_por_idx on public.programas (creado_por);
create index programas_publicado_por_idx on public.programas (publicado_por);

-- Misma actividad en todas las versiones (se copia al crear un borrador).
alter table public.actividades add column clave uuid not null default gen_random_uuid();
create index actividades_clave_idx on public.actividades (clave);

-- ── 3. Versión de cada trabajador ────────────────────────────────────────────────────────────────────────────
create table public.programa_inscripciones (
  trabajador_id uuid not null references public.trabajadores (id) on delete cascade,
  audiencia     text not null check (audiencia in ('trabajador', 'contratista')),
  programa_id   uuid not null,
  created_at    timestamptz not null default now(),
  primary key (trabajador_id, audiencia),
  constraint programa_inscripciones_programa_fk foreign key (programa_id, audiencia)
    references public.programas (id, audiencia) on delete restrict
);
alter table public.programa_inscripciones enable row level security;
create index programa_inscripciones_programa_idx on public.programa_inscripciones (programa_id, audiencia);
comment on table public.programa_inscripciones is
  'Versión del programa que recorre cada trabajador (0016): la publicada al entrar; no cambia al publicar otra.';

create table public.evaluacion_asignaciones (
  trabajador_id uuid not null references public.trabajadores (id) on delete cascade,
  curso_id      uuid not null,
  version_id    uuid not null,
  created_at    timestamptz not null default now(),
  primary key (trabajador_id, curso_id),
  constraint evaluacion_asignaciones_version_fk foreign key (version_id, curso_id)
    references public.evaluacion_versiones (id, curso_id) on delete restrict
);
alter table public.evaluacion_asignaciones enable row level security;
create index evaluacion_asignaciones_version_idx on public.evaluacion_asignaciones (version_id, curso_id);
comment on table public.evaluacion_asignaciones is
  'Versión de la evaluación de cada trabajador por curso (0016): la publicada al empezar; no cambia al publicar otra.';

-- Quien ya tiene avance queda en la versión 1 (la publicada de su audiencia).
with con_avance as (
  select trabajador_id from public.progreso_actividad
  union select trabajador_id from public.progreso_video
  union select trabajador_id from public.intentos
  union select trabajador_id from public.identificaciones_peligros
  union select trabajador_id from public.formatos_respuestas
  union select trabajador_id from public.contratista_requisitos
  union select trabajador_id from public.contratista_archivos
  union select trabajador_id from public.certificados
)
insert into public.programa_inscripciones (trabajador_id, audiencia, programa_id)
select t.id, aud.audiencia, p.id
from public.trabajadores t
join con_avance a on a.trabajador_id = t.id
cross join lateral (select case when t.tipo = 'Contratista' then 'contratista' else 'trabajador' end as audiencia) aud
join public.programas p on p.empresa_id = t.empresa_id and p.audiencia = aud.audiencia and p.estado = 'publicado'
on conflict do nothing;

-- Sus evaluaciones: las de su programa y las de los cursos donde ya presentó intentos (versión 1).
insert into public.evaluacion_asignaciones (trabajador_id, curso_id, version_id)
select distinct i.trabajador_id, a.curso_id, v.id
from public.programa_inscripciones i
join public.secciones s on s.programa_id = i.programa_id
join public.actividades a on a.seccion_id = s.id
join public.evaluacion_versiones v on v.curso_id = a.curso_id and v.version = 1
where a.tipo = 'evaluacion' or (a.tipo = 'modulo' and (a.config ->> 'evaluacion')::boolean)
on conflict do nothing;
insert into public.evaluacion_asignaciones (trabajador_id, curso_id, version_id)
select distinct x.trabajador_id, x.curso_id, x.version_id
from public.intentos x
on conflict do nothing;

-- ── 4. Envíos de formatos: versión del programa con la que se hicieron ──────────────────────────────────────
alter table public.formatos_respuestas
  add column programa_id uuid references public.programas (id) on delete restrict;
create index formatos_respuestas_programa_id_idx on public.formatos_respuestas (programa_id);
-- Los envíos son inmutables: el relleno de la versión es la única excepción (dentro de esta migración).
alter table public.formatos_respuestas disable trigger formatos_respuestas_inmutable;
update public.formatos_respuestas r set programa_id = i.programa_id
from public.programa_inscripciones i
where i.trabajador_id = r.trabajador_id;
alter table public.formatos_respuestas enable trigger formatos_respuestas_inmutable;

-- ── 5. Panel: cada trabajador se mide con su versión del programa ────────────────────────────────────────────
-- (misma firma y salida que 0012: admin_listar_trabajadores y admin_resumen la siguen usando). `p_programa_id` es
-- la versión publicada: la de quien aún no se ha inscrito.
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
  with personas as (
    select t.id, t.cedula, t.nombre, t.cargo, t.tipo, coalesce(ins.programa_id, p_programa_id) as programa_id
    from public.trabajadores t
    left join public.programa_inscripciones ins on ins.trabajador_id = t.id and ins.audiencia = 'trabajador'
    -- Solo la audiencia `trabajador`: los contratistas tienen su propia pestaña y su propio programa.
    where t.empresa_id = p_empresa_id and t.tipo = 'Trabajador'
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
      when c.id is not null and not c.revocado then 'completado'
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
  left join public.certificados c on c.trabajador_id = t.id and c.programa_id = t.programa_id
$$;
revoke execute on function public.admin_estado_trabajadores(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_estado_trabajadores(uuid, uuid) to service_role;

-- Filtro "formatos pendientes" con los formatos de la versión de cada trabajador (misma firma que 0010).
create or replace function public.admin_listar_trabajadores(
  p_empresa_id          uuid,
  p_programa_id         uuid,
  p_buscar              text default null,
  p_estado              text default null,
  p_tipo                text default null,
  p_limite              integer default null,
  p_offset              integer default 0,
  p_formatos_pendientes boolean default false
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
    -- Algún formato digital de su versión del programa sin enviar.
    and (not coalesce(p_formatos_pendientes, false) or exists (
      select 1
      from public.actividades a
      join public.secciones s on s.id = a.seccion_id
      where s.programa_id = coalesce(
          (select ins.programa_id from public.programa_inscripciones ins
           where ins.trabajador_id = e.trabajador_id and ins.audiencia = 'trabajador'),
          p_programa_id)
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
revoke execute on function public.admin_listar_trabajadores(uuid, uuid, text, text, text, integer, integer, boolean)
  from public, anon, authenticated;
grant execute on function public.admin_listar_trabajadores(uuid, uuid, text, text, text, integer, integer, boolean)
  to service_role;

-- ── Seguridad (igual que 0001–0015) ──────────────────────────────────────────────────────────────────────────
revoke truncate, references, trigger on all tables in schema public from service_role;
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
