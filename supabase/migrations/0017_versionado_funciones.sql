-- 0017 · Operaciones del versionado (atómicas): crear el borrador, publicarlo y descartarlo.
--
-- Copiar una versión toca varias tablas (versión + preguntas + opciones, o programa + secciones + actividades) y
-- publicar cambia dos filas a la vez (la publicada pasa a archivada): cada operación es una función para que ocurra
-- entera o no ocurra. Las valida el backend (`contenidoService`) antes de llamarlas; aquí solo se garantiza el
-- estado (borrador) y la unicidad (un borrador y una publicada por pieza).
--
-- Seguridad igual que 0001–0016: funciones SECURITY INVOKER con search_path vacío; solo service_role las ejecuta.

-- ── Evaluaciones ─────────────────────────────────────────────────────────────────────────────────────────────

-- Borrador de la evaluación de un curso: el que ya existe, o una copia de la publicada (o de la última versión)
-- con sus preguntas activas y sus opciones. Sin versiones previas, uno vacío con la configuración por defecto.
create function public.contenido_borrador_evaluacion(p_curso_id uuid, p_admin_id uuid)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_borrador uuid;
  v_base     public.evaluacion_versiones%rowtype;
  v_nueva    uuid;
  v_pregunta record;
  v_id       uuid;
begin
  select id into v_borrador from public.evaluacion_versiones where curso_id = p_curso_id and estado = 'borrador';
  if v_borrador is not null then return v_borrador; end if;

  select * into v_base
  from public.evaluacion_versiones
  where curso_id = p_curso_id
  order by (estado = 'publicado') desc, version desc
  limit 1;

  insert into public.evaluacion_versiones (curso_id, version, estado, preguntas_por_intento, nota_minima, modo_nota,
                                           max_intentos, orden_fijo, basada_en, creado_por)
  values (
    p_curso_id,
    coalesce((select max(v.version) from public.evaluacion_versiones v where v.curso_id = p_curso_id), 0) + 1,
    'borrador',
    coalesce(v_base.preguntas_por_intento, 10),
    coalesce(v_base.nota_minima, 8),
    coalesce(v_base.modo_nota, 'puntaje'),
    coalesce(v_base.max_intentos, 3),
    coalesce(v_base.orden_fijo, false),
    v_base.id,
    p_admin_id
  )
  returning id into v_nueva;

  -- Las preguntas desactivadas no pasan a la nueva versión.
  for v_pregunta in
    select * from public.preguntas p where p.version_id = v_base.id and p.activa order by p.orden nulls last, p.id
  loop
    insert into public.preguntas (curso_id, version_id, orden, enunciado, ayuda, tipo, seleccionar, grupos, califica,
                                  puntos, es_prueba, activa)
    values (p_curso_id, v_nueva, v_pregunta.orden, v_pregunta.enunciado, v_pregunta.ayuda, v_pregunta.tipo,
            v_pregunta.seleccionar, v_pregunta.grupos, v_pregunta.califica, v_pregunta.puntos, v_pregunta.es_prueba, true)
    returning id into v_id;
    insert into public.opciones (pregunta_id, texto, es_correcta, grupo, orden, fija)
    select v_id, o.texto, o.es_correcta, o.grupo, o.orden, o.fija
    from public.opciones o
    where o.pregunta_id = v_pregunta.id;
  end loop;
  return v_nueva;
exception
  -- Otro admin creó el borrador a la vez (índice de un borrador por curso): se devuelve ese.
  when unique_violation then
    select id into v_borrador from public.evaluacion_versiones where curso_id = p_curso_id and estado = 'borrador';
    return v_borrador;
end;
$$;

-- Publica el borrador: la publicada pasa a archivada (quien ya la tiene asignada la conserva).
create function public.contenido_publicar_evaluacion(p_version_id uuid, p_admin_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_curso uuid;
begin
  select curso_id into v_curso
  from public.evaluacion_versiones
  where id = p_version_id and estado = 'borrador'
  for update;
  if v_curso is null then
    raise exception 'contenido: la versión no es un borrador' using errcode = 'P0002';
  end if;
  update public.evaluacion_versiones set estado = 'archivado', archivado_at = now(), updated_at = now()
  where curso_id = v_curso and estado = 'publicado';
  update public.evaluacion_versiones
  set estado = 'publicado', publicado_at = now(), publicado_por = p_admin_id, updated_at = now()
  where id = p_version_id;
end;
$$;

-- Descarta el borrador (nadie lo usa: las asignaciones y los intentos son de versiones publicadas).
create function public.contenido_descartar_evaluacion(p_version_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.evaluacion_versiones where id = p_version_id and estado = 'borrador') then
    raise exception 'contenido: la versión no es un borrador' using errcode = 'P0002';
  end if;
  delete from public.opciones o using public.preguntas p where o.pregunta_id = p.id and p.version_id = p_version_id;
  delete from public.preguntas where version_id = p_version_id;
  delete from public.evaluacion_versiones where id = p_version_id;
end;
$$;

-- ── Programas ────────────────────────────────────────────────────────────────────────────────────────────────

-- Borrador del programa de una empresa y audiencia: el que ya existe, o una copia de la publicada (o de la
-- última) con ids nuevos para secciones y actividades, la misma `clave` y las referencias internas (depende_de,
-- asistencia → actividad de origen) apuntando a las copias.
create function public.contenido_borrador_programa(p_empresa_id uuid, p_audiencia text, p_admin_id uuid)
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
                                  curso_id, depende_de, formato_id, clave)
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
    a.clave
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

-- Publica el borrador del programa: la publicada pasa a archivada (los inscritos en ella la terminan).
create function public.contenido_publicar_programa(p_programa_id uuid, p_admin_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_empresa   uuid;
  v_audiencia text;
begin
  select empresa_id, audiencia into v_empresa, v_audiencia
  from public.programas
  where id = p_programa_id and estado = 'borrador'
  for update;
  if v_empresa is null then
    raise exception 'contenido: el programa no es un borrador' using errcode = 'P0002';
  end if;
  update public.programas set estado = 'archivado', archivado_at = now(), updated_at = now()
  where empresa_id = v_empresa and audiencia = v_audiencia and estado = 'publicado';
  update public.programas
  set estado = 'publicado', publicado_at = now(), publicado_por = p_admin_id, updated_at = now()
  where id = p_programa_id;
end;
$$;

-- Descarta el borrador del programa (nadie está inscrito en un borrador).
create function public.contenido_descartar_programa(p_programa_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.programas where id = p_programa_id and estado = 'borrador') then
    raise exception 'contenido: el programa no es un borrador' using errcode = 'P0002';
  end if;
  -- `depende_de` es ON DELETE RESTRICT: primero se sueltan las dependencias internas.
  update public.actividades a set depende_de = null
  from public.secciones s
  where s.id = a.seccion_id and s.programa_id = p_programa_id and a.depende_de is not null;
  delete from public.actividades a using public.secciones s where s.id = a.seccion_id and s.programa_id = p_programa_id;
  delete from public.secciones where programa_id = p_programa_id;
  delete from public.programas where id = p_programa_id;
end;
$$;

-- ── Privilegios: solo el backend (service_role) ──────────────────────────────────────────────────────────────
revoke execute on function public.contenido_borrador_evaluacion(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.contenido_publicar_evaluacion(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.contenido_descartar_evaluacion(uuid) from public, anon, authenticated;
revoke execute on function public.contenido_borrador_programa(uuid, text, uuid) from public, anon, authenticated;
revoke execute on function public.contenido_publicar_programa(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.contenido_descartar_programa(uuid) from public, anon, authenticated;
grant execute on function public.contenido_borrador_evaluacion(uuid, uuid) to service_role;
grant execute on function public.contenido_publicar_evaluacion(uuid, uuid) to service_role;
grant execute on function public.contenido_descartar_evaluacion(uuid) to service_role;
grant execute on function public.contenido_borrador_programa(uuid, text, uuid) to service_role;
grant execute on function public.contenido_publicar_programa(uuid, uuid) to service_role;
grant execute on function public.contenido_descartar_programa(uuid) to service_role;

-- ── Seguridad (igual que 0001–0016) ──────────────────────────────────────────────────────────────────────────
revoke truncate, references, trigger on all tables in schema public from service_role;
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
