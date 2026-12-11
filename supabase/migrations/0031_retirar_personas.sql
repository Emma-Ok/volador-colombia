-- 0031 · Retirar personas de la nómina sin borrar nada, y marcar cuentas de prueba internas.
--
-- `trabajadores.estado` (`activo` | `retirado`) es la situación de la persona en la empresa; no es el avance
-- ("Sin iniciar / En progreso / Completado"), que se sigue calculando en `admin_estado_personas`. En la API viaja
-- como `situacion`. Certificados, firmas, intentos y reportes de un retirado no se tocan: son su historial.
--
-- `vigente` es el ÚNICO lugar donde se define quién cuenta en el panel: activo y no es de prueba. El dashboard, la
-- lista por defecto, el tablero de contratistas, la matriz, el CSV de cumplimiento y las notificaciones filtran por
-- esa columna. Los reportes de condiciones inseguras y el consolidado de peligros solo excluyen `es_prueba`: el
-- peligro sigue en la obra aunque la persona se haya ido.
--
-- Compatible con el Worker desplegado: no cambia ninguna firma existente (función nueva para la lista con situación).

-- ── 1. Columnas ──────────────────────────────────────────────────────────────────────────────────────────────
alter table public.trabajadores
  add column if not exists estado        text not null default 'activo',
  add column if not exists fecha_retiro  date,
  add column if not exists motivo_retiro text,
  add column if not exists retirado_por  uuid references public.admins (id) on delete set null,
  add column if not exists es_prueba     boolean not null default false;
alter table public.trabajadores
  add column if not exists vigente boolean generated always as (estado = 'activo' and not es_prueba) stored;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'trabajadores_estado_check' and conrelid = 'public.trabajadores'::regclass) then
    alter table public.trabajadores add constraint trabajadores_estado_check check (estado in ('activo', 'retirado'));
  end if;
  -- Retirado ⇔ con fecha y motivo. `retirado_por` puede quedar nulo si se borra el admin.
  if not exists (select 1 from pg_constraint where conname = 'trabajadores_retiro_coherente' and conrelid = 'public.trabajadores'::regclass) then
    alter table public.trabajadores add constraint trabajadores_retiro_coherente check (
      case when estado = 'retirado'
        then fecha_retiro is not null and motivo_retiro is not null
             and btrim(motivo_retiro) <> '' and char_length(motivo_retiro) <= 200
        else fecha_retiro is null and motivo_retiro is null and retirado_por is null
      end
    );
  end if;
end $$;

create index if not exists trabajadores_retirado_por_idx on public.trabajadores (retirado_por);

comment on column public.trabajadores.estado is
  'Situación en la empresa: activo | retirado. Un retirado no puede ingresar; su historial se conserva.';
comment on column public.trabajadores.es_prueba is
  'Cuenta de prueba interna: puede ingresar, pero no cuenta en métricas, listas, exportes, reportes ni notificaciones.';
comment on column public.trabajadores.vigente is
  'Cuenta en el panel: activo y no es de prueba (generada). Única definición del filtro: no repetir la condición.';

-- ── 2. Lista de personas con su situación ────────────────────────────────────────────────────────────────────
-- `p_situacion`: null = vigentes (por defecto) · 'retirados' · 'prueba' (las marcadas, también si están retiradas).
create or replace function public.admin_listar_personas_situacion(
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
  from public.admin_estado_personas(p_empresa_id, p_programa_trabajadores, p_programa_contratistas) e
  join public.trabajadores t on t.id = e.trabajador_id
  where case p_situacion
          when 'retirados' then t.estado = 'retirado'
          when 'prueba' then t.es_prueba
          else t.vigente
        end
    and (p_buscar is null or position(lower(p_buscar) in lower(e.nombre)) > 0 or position(p_buscar in e.cedula) > 0)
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
revoke execute on function
  public.admin_listar_personas_situacion(uuid, uuid, uuid, text, text, text, integer, integer, boolean, text)
  from public, anon, authenticated;
grant execute on function
  public.admin_listar_personas_situacion(uuid, uuid, uuid, text, text, text, integer, integer, boolean, text)
  to service_role;

-- La de 0025 (la usa el Worker anterior) pasa a ser la misma lista, solo con los vigentes.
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
  select
    l.trabajador_id, l.cedula, l.nombre, l.cargo, l.tipo, l.empresa_contratista, l.registrado_at,
    l.sin_fecha_expedicion, l.programa_id, l.actividades_completadas, l.actividades_total,
    l.porcentaje_video, l.video_completado, l.intentos_usados, l.mejor_puntaje, l.total_preguntas,
    l.peligros, l.certificado_codigo, l.certificado_fecha, l.certificado_revocado, l.estado, l.total
  from public.admin_listar_personas_situacion(
    p_empresa_id, p_programa_trabajadores, p_programa_contratistas, p_buscar, p_estado, p_tipo, p_limite, p_offset,
    p_formatos_pendientes
  ) l
$$;

-- ── 3. Tarjetas del resumen: solo vigentes ───────────────────────────────────────────────────────────────────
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
  left join (
    select p.*
    from public.admin_estado_personas(p_empresa_id, p_programa_trabajadores, p_programa_contratistas) p
    join public.trabajadores t on t.id = p.trabajador_id and t.vigente
  ) e on e.tipo = tipos.tipo
  group by tipos.tipo
  order by tipos.tipo = 'Contratista', tipos.tipo
$$;

-- ── 4. Reportes de condiciones inseguras: sin los de las cuentas de prueba ───────────────────────────────────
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
  join public.trabajadores t on t.id = r.trabajador_id and not t.es_prueba
  where r.empresa_id = p_empresa_id;
$$;

create or replace function public.reporte_sedes(p_empresa_id uuid)
returns table (sede text)
language sql
stable
set search_path = ''
as $$
  select distinct x.s
  from (
    select btrim(r.sede) as s
    from public.reportes_condicion r
    join public.trabajadores t on t.id = r.trabajador_id and not t.es_prueba
    where r.empresa_id = p_empresa_id and r.sede is not null
    union
    select btrim(t.sede) from public.trabajadores t where t.empresa_id = p_empresa_id and t.sede is not null and not t.es_prueba
  ) x
  where x.s <> ''
  order by x.s;
$$;

-- ── Seguridad (igual que las demás) ──────────────────────────────────────────────────────────────────────────
-- RLS de `trabajadores` sigue activa y sin políticas (deny-all): las columnas nuevas no necesitan más. `create or
-- replace` conserva los permisos de las funciones que ya existían.
grant select, insert, update, delete on all tables in schema public to service_role;
