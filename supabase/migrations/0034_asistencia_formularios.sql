-- 0034 · Registro de asistencia con formulario por módulo.
--
-- Hasta ahora la asistencia de un módulo se daba por registrada sola al terminar sus pasos. Desde aquí, cada versión
-- de un módulo puede llevar su formulario (`actividades.formulario_asistencia`, el que SST tenía en Google Forms): la
-- persona lo responde una vez por ciclo y el módulo no se completa sin una respuesta válida. Sin formulario (null),
-- todo sigue como antes. Cada persona responde el de la versión en la que está inscrita: quien ya hizo su módulo con
-- una versión anterior no pierde nada ni se le pide.
--
-- - `empresas_origen`: catálogo de empresas de donde viene la gente. "Otro" no es fila: es texto libre en la persona.
-- - `empresas.proyecto_nombre`: reemplaza `{proyecto}` en los textos del formulario.
-- - `trabajadores.correo`, `empresa_origen_id` y `empresa_origen_otro`: el pre-registro no los tenía. El contratista
--   con empresa contratista (0012) sigue usando esa: es la que revisa SST, con su NIT.
-- - `asistencia_respuestas`: copia de los datos y las respuestas. INMUTABLE (trigger: ni update ni delete).
-- - `audit_log.trabajador_id`: la persona completa su propio pre-registro; ahí no hay un admin que auditar.
--
-- RLS sin políticas (deny-all para anon/authenticated): solo el backend con la service role. Idempotente.

-- ── 1. Catálogo de empresas de origen ────────────────────────────────────────────────────────────────────────
create table if not exists public.empresas_origen (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete restrict,
  nombre     text not null check (btrim(nombre) <> '' and char_length(nombre) <= 120),
  orden      integer not null default 1 check (orden > 0),
  activo     boolean not null default true,
  creado_en  timestamptz not null default now()
);
create unique index if not exists empresas_origen_empresa_nombre_key on public.empresas_origen (empresa_id, lower(nombre));
alter table public.empresas_origen enable row level security;
comment on table public.empresas_origen is
  'Empresas de donde viene la gente (0034). Se desactivan, no se borran. "Otro" es texto libre en la persona, no una fila.';

insert into public.empresas_origen (empresa_id, nombre, orden)
select e.id, x.nombre, x.orden::integer
from public.empresas e
cross join unnest(array[
  'Volador Colombia S.A.S.', 'A Tiempo Servicios Temporales', 'Proyectamos', 'Kluane', 'Volar',
  'Contratista independiente', 'Consultor', 'Visitante'
]) with ordinality as x (nombre, orden)
where e.codigo_acceso = 'VOLADOR'
on conflict do nothing;

-- ── 2. Nombre del proyecto ───────────────────────────────────────────────────────────────────────────────────
alter table public.empresas add column if not exists proyecto_nombre text not null default 'Cobrasco';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'empresas_proyecto_nombre_check' and conrelid = 'public.empresas'::regclass) then
    alter table public.empresas add constraint empresas_proyecto_nombre_check
      check (btrim(proyecto_nombre) <> '' and char_length(proyecto_nombre) <= 80);
  end if;
end $$;
comment on column public.empresas.proyecto_nombre is 'Reemplaza {proyecto} en los formularios de asistencia.';

-- ── 3. Pre-registro de la persona ────────────────────────────────────────────────────────────────────────────
alter table public.trabajadores
  add column if not exists correo              text,
  add column if not exists empresa_origen_id   uuid references public.empresas_origen (id) on delete restrict,
  add column if not exists empresa_origen_otro text;
create index if not exists trabajadores_empresa_origen_idx on public.trabajadores (empresa_origen_id);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'trabajadores_preregistro_check' and conrelid = 'public.trabajadores'::regclass) then
    alter table public.trabajadores add constraint trabajadores_preregistro_check check (
      (correo is null or (btrim(correo) <> '' and char_length(correo) <= 254))
      and (empresa_origen_otro is null or char_length(btrim(empresa_origen_otro)) between 2 and 120)
      and (empresa_origen_id is null or empresa_origen_otro is null)
    );
  end if;
end $$;
comment on column public.trabajadores.empresa_origen_otro is 'Empresa escrita por la persona ("Otro"), si no está en empresas_origen.';

-- La empresa del contratista ya es un catálogo (`empresas_contratistas`): solo se enlaza si el nombre es el mismo
-- (sin tildes, mayúsculas ni espacios de más). Las demás conservan su empresa contratista, que sigue mandando.
update public.trabajadores t
set empresa_origen_id = o.id
from public.empresas_contratistas c
join public.empresas_origen o
  on o.empresa_id = c.empresa_id
 and translate(lower(btrim(o.nombre)), 'áéíóúüñ', 'aeiouun') = translate(lower(btrim(c.nombre)), 'áéíóúüñ', 'aeiouun')
where c.id = t.empresa_contratista_id and t.empresa_origen_id is null and t.empresa_origen_otro is null;

-- ── 4. Formulario por versión de módulo (solo se edita en borrador) ──────────────────────────────────────────
alter table public.actividades add column if not exists formulario_asistencia jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'actividades_formulario_asistencia_check' and conrelid = 'public.actividades'::regclass) then
    alter table public.actividades add constraint actividades_formulario_asistencia_check
      check (formulario_asistencia is null or (tipo = 'modulo' and jsonb_typeof(formulario_asistencia) = 'object'));
  end if;
end $$;
comment on column public.actividades.formulario_asistencia is
  'FormularioAsistencia (shared) del módulo en esta versión del programa; null = la asistencia se registra sola.';

create or replace function public.actividades_formulario_solo_borrador()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_estado text;
begin
  if coalesce(current_setting('volador.carga_inicial', true), '') = 'on' then return new; end if;
  if tg_op = 'INSERT' then
    if new.formulario_asistencia is null then return new; end if;
  elsif new.formulario_asistencia is not distinct from old.formulario_asistencia then
    return new;
  end if;
  -- `for share`: espera a una publicación en curso y ve el estado que quedó.
  select p.estado into v_estado
  from public.secciones s
  join public.programas p on p.id = s.programa_id
  where s.id = new.seccion_id
  for share of p;
  if v_estado is distinct from 'borrador' then
    raise exception 'contenido: el formulario de asistencia solo se edita en un borrador' using errcode = 'P0002';
  end if;
  return new;
end;
$$;
create or replace trigger actividades_formulario_solo_borrador
  before insert or update on public.actividades
  for each row execute function public.actividades_formulario_solo_borrador();

-- `null` quita el formulario. Solo módulos de un borrador (si no, P0002).
create or replace function public.contenido_formulario_asistencia(p_actividad_id uuid, p_formulario jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_seccion uuid;
begin
  select seccion_id into v_seccion from public.actividades where id = p_actividad_id and tipo = 'modulo' for update;
  if v_seccion is null then
    raise exception 'contenido: el módulo no existe' using errcode = 'P0002';
  end if;
  perform public.contenido_programa_borrador_de_seccion(v_seccion);
  update public.actividades set formulario_asistencia = nullif(p_formulario, 'null'::jsonb) where id = p_actividad_id;
end;
$$;

-- La de 0017, copiando también el formulario.
create or replace function public.contenido_borrador_programa(p_empresa_id uuid, p_audiencia text, p_admin_id uuid)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_borrador    uuid;
  v_base        public.programas%rowtype;
  v_nuevo       uuid;
  v_secciones   jsonb := '{}'::jsonb;
  v_actividades jsonb := '{}'::jsonb;
  r             record;
begin
  select id into v_borrador
  from public.programas
  where empresa_id = p_empresa_id and audiencia = p_audiencia and estado = 'borrador';
  if v_borrador is not null then return v_borrador; end if;

  select * into v_base
  from public.programas
  where empresa_id = p_empresa_id and audiencia = p_audiencia
  order by (estado = 'publicado') desc, version desc
  limit 1;
  if v_base.id is null then
    raise exception 'contenido: la empresa no tiene programa para esa audiencia' using errcode = 'P0002';
  end if;

  insert into public.programas (empresa_id, audiencia, nombre, proyecto, estado, version, basado_en, creado_por)
  values (
    p_empresa_id, p_audiencia, v_base.nombre, v_base.proyecto, 'borrador',
    (select max(p.version) from public.programas p where p.empresa_id = p_empresa_id and p.audiencia = p_audiencia) + 1,
    v_base.id, p_admin_id
  )
  returning id into v_nuevo;

  for r in select s.id from public.secciones s where s.programa_id = v_base.id loop
    v_secciones := v_secciones || jsonb_build_object(r.id::text, gen_random_uuid());
  end loop;
  insert into public.secciones (id, programa_id, nombre, descripcion, orden)
  select (v_secciones ->> s.id::text)::uuid, v_nuevo, s.nombre, s.descripcion, s.orden
  from public.secciones s
  where s.programa_id = v_base.id;

  for r in
    select a.id from public.actividades a join public.secciones s on s.id = a.seccion_id where s.programa_id = v_base.id
  loop
    v_actividades := v_actividades || jsonb_build_object(r.id::text, gen_random_uuid());
  end loop;
  insert into public.actividades (id, seccion_id, codigo, titulo, descripcion, tipo, orden, obligatoria, config,
                                  curso_id, depende_de, formato_id, clave, formulario_asistencia)
  select
    (v_actividades ->> a.id::text)::uuid,
    (v_secciones ->> a.seccion_id::text)::uuid,
    a.codigo, a.titulo, a.descripcion, a.tipo, a.orden, a.obligatoria,
    case
      when a.tipo = 'asistencia' and v_actividades ? (a.config ->> 'actividad_origen_id')
        then jsonb_set(a.config, '{actividad_origen_id}', v_actividades -> (a.config ->> 'actividad_origen_id'))
      else a.config
    end,
    a.curso_id,
    (v_actividades ->> a.depende_de::text)::uuid,
    a.formato_id,
    a.clave,
    a.formulario_asistencia
  from public.actividades a
  join public.secciones s on s.id = a.seccion_id
  where s.programa_id = v_base.id;
  return v_nuevo;
exception
  when unique_violation then
    select id into v_borrador
    from public.programas
    where empresa_id = p_empresa_id and audiencia = p_audiencia and estado = 'borrador';
    return v_borrador;
end;
$$;

-- ── 5. Respuestas (inmutables) ───────────────────────────────────────────────────────────────────────────────
create table if not exists public.asistencia_respuestas (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresas (id) on delete restrict,
  trabajador_id     uuid not null references public.trabajadores (id) on delete restrict,
  -- El módulo, el mismo en todas las versiones (y audiencias).
  curso_id          uuid not null references public.cursos (id) on delete restrict,
  -- El módulo en la versión del programa que la persona respondió.
  actividad_id      uuid not null references public.actividades (id) on delete restrict,
  ciclo             integer not null default 1 check (ciclo >= 1),
  intento           integer not null default 1 check (intento >= 1),
  -- {nombre, documento, empresa, cargo, correo, modalidad}: copia del pre-registro al responder.
  datos_precargados jsonb not null check (jsonb_typeof(datos_precargados) = 'object'),
  respuestas        jsonb not null check (jsonb_typeof(respuestas) = 'object'),
  -- {puntaje, aprobado, nota_minima, bloqueante}; null si el formulario no se califica.
  calificacion      jsonb check (calificacion is null or jsonb_typeof(calificacion) = 'object'),
  alertas           text[] not null default '{}',
  -- Cuenta como asistencia: no se califica, no es bloqueante o la aprobó.
  valida            boolean not null,
  creado_en         timestamptz not null default now(),
  constraint asistencia_respuestas_intento_key unique (trabajador_id, actividad_id, ciclo, intento)
);
-- Una sola válida por persona, módulo y ciclo (dos envíos a la vez).
create unique index if not exists asistencia_respuestas_valida_key
  on public.asistencia_respuestas (trabajador_id, actividad_id, ciclo) where valida;
create index if not exists asistencia_respuestas_modulo_idx on public.asistencia_respuestas (empresa_id, curso_id, creado_en);
create index if not exists asistencia_respuestas_curso_idx on public.asistencia_respuestas (curso_id);
create index if not exists asistencia_respuestas_actividad_idx on public.asistencia_respuestas (actividad_id);
alter table public.asistencia_respuestas enable row level security;
comment on table public.asistencia_respuestas is
  'Registro de asistencia por módulo (0034): inmutable. Datos personales (Ley 1581): en el panel, solo el rol sst y auditado.';

create or replace function public.asistencia_respuestas_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'asistencia_respuestas: un registro de asistencia no se modifica ni se borra'
    using errcode = 'check_violation';
end;
$$;
create or replace trigger asistencia_respuestas_inmutable
  before update or delete on public.asistencia_respuestas
  for each row execute function public.asistencia_respuestas_inmutable();

-- ── 6. Auditoría de lo que hace la propia persona ────────────────────────────────────────────────────────────
alter table public.audit_log add column if not exists trabajador_id uuid references public.trabajadores (id) on delete restrict;
create index if not exists audit_log_trabajador_idx on public.audit_log (trabajador_id) where trabajador_id is not null;
alter table public.audit_log alter column admin_id drop not null;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'audit_log_actor_check' and conrelid = 'public.audit_log'::regclass) then
    alter table public.audit_log add constraint audit_log_actor_check check (num_nonnulls(admin_id, trabajador_id) = 1);
  end if;
end $$;
comment on column public.audit_log.trabajador_id is 'Actor, cuando lo hizo la propia persona (completar_preregistro) y no un admin.';

-- ── 7. Notificación del sistema: alguien respondió con alertas ───────────────────────────────────────────────
alter table public.notificaciones drop constraint if exists notificaciones_evento_check;
alter table public.notificaciones add constraint notificaciones_evento_check check (evento in (
  'reporte_riesgo_nuevo', 'evaluacion_reprobada_max_intentos', 'certificado_emitido', 'formato_firmado',
  'inscripcion_estancada', 'reporte_condicion_nuevo', 'certificado_por_vencer', 'certificado_vencido',
  'certificado_sin_imagen', 'asistencia_refuerzo'));

-- ── Seguridad (igual que las demás) ──────────────────────────────────────────────────────────────────────────
do $$
declare
  f text;
begin
  foreach f in array array[
    'actividades_formulario_solo_borrador()',
    'asistencia_respuestas_inmutable()',
    'contenido_formulario_asistencia(uuid, jsonb)',
    'contenido_borrador_programa(uuid, text, uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
