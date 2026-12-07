-- 0023 · El contenido publicado no se edita (revisión de seguridad del gestor: Media 1 y Baja 5).
--
-- Antes, el backend comprobaba el borrador y después escribía en `preguntas` / `opciones` filtrando solo por id:
-- si otro admin publicaba en medio, la edición caía sobre la versión publicada (y asignada). Ahora:
--
-- 1. Las ediciones de preguntas son funciones atómicas que bloquean la versión (`for update`) y exigen que sea
--    borrador (P0002 → 409 `version_cambio`): `contenido_guardar_pregunta` (crear o reemplazar con sus opciones),
--    `contenido_quitar_pregunta` y `contenido_ordenar_preguntas`.
-- 2. Defensa en profundidad: un trigger en `preguntas` y `opciones` rechaza INSERT / UPDATE / DELETE si la versión
--    no es borrador (bloquea la fila de la versión con `for share`, así que espera a una publicación en curso).
--    Las cargas de datos (seed) lo saltan con `set volador.carga_inicial = 'on'` en su sesión.
-- 3. Descartar un borrador (evaluación o programa) bloquea la fila antes de borrar y borra solo si sigue siendo
--    borrador: ya no puede borrar una versión que se publicó a la vez.
--
-- Idempotente: `create or replace` en funciones y triggers.

-- ── 2. Trigger: solo se escribe en preguntas y opciones de un borrador ───────────────────────────────────────
create or replace function public.contenido_solo_borrador()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_versiones uuid[];
  v_version   uuid;
  v_estado    text;
begin
  if coalesce(current_setting('volador.carga_inicial', true), '') = 'on' then
    return coalesce(new, old);
  end if;
  if tg_table_name = 'preguntas' then
    v_versiones := array_remove(array[
      case when tg_op <> 'INSERT' then old.version_id end,
      case when tg_op <> 'DELETE' then new.version_id end
    ], null);
  else
    select array_agg(distinct p.version_id) into v_versiones
    from public.preguntas p
    where p.id in (
      case when tg_op <> 'INSERT' then old.pregunta_id end,
      case when tg_op <> 'DELETE' then new.pregunta_id end
    );
  end if;
  foreach v_version in array coalesce(v_versiones, '{}') loop
    select estado into v_estado from public.evaluacion_versiones where id = v_version for share;
    if v_estado is distinct from 'borrador' then
      raise exception 'contenido: la versión % no es un borrador', v_version using errcode = 'P0002';
    end if;
  end loop;
  return coalesce(new, old);
end;
$$;

create or replace trigger preguntas_solo_borrador
  before insert or update or delete on public.preguntas
  for each row execute function public.contenido_solo_borrador();

create or replace trigger opciones_solo_borrador
  before insert or update or delete on public.opciones
  for each row execute function public.contenido_solo_borrador();

-- ── 1. Ediciones atómicas de preguntas ───────────────────────────────────────────────────────────────────────

-- Bloquea la versión y exige que sea el borrador de ese curso.
create or replace function public.contenido_bloquear_borrador(p_version_id uuid, p_curso_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform 1
  from public.evaluacion_versiones
  where id = p_version_id and (p_curso_id is null or curso_id = p_curso_id) and estado = 'borrador'
  for update;
  if not found then
    raise exception 'contenido: la versión no es un borrador' using errcode = 'P0002';
  end if;
end;
$$;

-- Crea (p_pregunta_id null) o reemplaza una pregunta del borrador con sus opciones, en una sola transacción.
-- p_fila: {tipo, enunciado, ayuda, seleccionar, grupos, califica, puntos}; p_opciones: [{texto, es_correcta,
-- grupo, fija}] en orden.
create or replace function public.contenido_guardar_pregunta(
  p_version_id uuid, p_curso_id uuid, p_pregunta_id uuid, p_fila jsonb, p_opciones jsonb
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid := p_pregunta_id;
begin
  perform public.contenido_bloquear_borrador(p_version_id, p_curso_id);
  if v_id is null then
    insert into public.preguntas
      (curso_id, version_id, orden, es_prueba, activa, tipo, enunciado, ayuda, seleccionar, grupos, califica, puntos)
    select p_curso_id, p_version_id, coalesce(max(p.orden), 0) + 1, false, true,
           p_fila ->> 'tipo', p_fila ->> 'enunciado', p_fila ->> 'ayuda', (p_fila ->> 'seleccionar')::integer,
           nullif(p_fila -> 'grupos', 'null'::jsonb), (p_fila ->> 'califica')::boolean, (p_fila ->> 'puntos')::integer
    from public.preguntas p
    where p.version_id = p_version_id
    returning id into v_id;
  else
    update public.preguntas
    set tipo = p_fila ->> 'tipo',
        enunciado = p_fila ->> 'enunciado',
        ayuda = p_fila ->> 'ayuda',
        seleccionar = (p_fila ->> 'seleccionar')::integer,
        grupos = nullif(p_fila -> 'grupos', 'null'::jsonb),
        califica = (p_fila ->> 'califica')::boolean,
        puntos = (p_fila ->> 'puntos')::integer,
        activa = true
    where id = v_id and version_id = p_version_id;
    if not found then
      raise exception 'contenido: la pregunta no es del borrador' using errcode = 'P0002';
    end if;
    delete from public.opciones where pregunta_id = v_id;
  end if;
  insert into public.opciones (pregunta_id, texto, es_correcta, grupo, orden, fija)
  select v_id, o.valor ->> 'texto', (o.valor ->> 'es_correcta')::boolean, o.valor ->> 'grupo', o.n::integer,
         coalesce((o.valor ->> 'fija')::boolean, false)
  from jsonb_array_elements(coalesce(p_opciones, '[]'::jsonb)) with ordinality as o (valor, n);
  return v_id;
end;
$$;

create or replace function public.contenido_quitar_pregunta(p_version_id uuid, p_pregunta_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform public.contenido_bloquear_borrador(p_version_id, null);
  delete from public.opciones o using public.preguntas p
  where o.pregunta_id = p.id and p.id = p_pregunta_id and p.version_id = p_version_id;
  delete from public.preguntas where id = p_pregunta_id and version_id = p_version_id;
end;
$$;

-- Orden 1…N según p_ids (solo las preguntas de esa versión).
create or replace function public.contenido_ordenar_preguntas(p_version_id uuid, p_ids uuid[])
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform public.contenido_bloquear_borrador(p_version_id, null);
  update public.preguntas p
  set orden = t.n
  from unnest(p_ids) with ordinality as t (id, n)
  where p.id = t.id and p.version_id = p_version_id;
end;
$$;

-- ── 3. Descartes con bloqueo ─────────────────────────────────────────────────────────────────────────────────
create or replace function public.contenido_descartar_evaluacion(p_version_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform public.contenido_bloquear_borrador(p_version_id, null);
  delete from public.opciones o using public.preguntas p where o.pregunta_id = p.id and p.version_id = p_version_id;
  delete from public.preguntas where version_id = p_version_id;
  delete from public.evaluacion_versiones where id = p_version_id and estado = 'borrador';
end;
$$;

create or replace function public.contenido_descartar_programa(p_programa_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform 1 from public.programas where id = p_programa_id and estado = 'borrador' for update;
  if not found then
    raise exception 'contenido: el programa no es un borrador' using errcode = 'P0002';
  end if;
  -- `depende_de` es ON DELETE RESTRICT: primero se sueltan las dependencias internas.
  update public.actividades a set depende_de = null
  from public.secciones s
  where s.id = a.seccion_id and s.programa_id = p_programa_id and a.depende_de is not null;
  delete from public.actividades a using public.secciones s where s.id = a.seccion_id and s.programa_id = p_programa_id;
  delete from public.secciones where programa_id = p_programa_id;
  delete from public.programas where id = p_programa_id and estado = 'borrador';
end;
$$;

-- ── Privilegios: solo el backend (service_role) ──────────────────────────────────────────────────────────────
revoke execute on function public.contenido_solo_borrador() from public, anon, authenticated;
revoke execute on function public.contenido_bloquear_borrador(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.contenido_guardar_pregunta(uuid, uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.contenido_quitar_pregunta(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.contenido_ordenar_preguntas(uuid, uuid[]) from public, anon, authenticated;
revoke execute on function public.contenido_descartar_evaluacion(uuid) from public, anon, authenticated;
revoke execute on function public.contenido_descartar_programa(uuid) from public, anon, authenticated;
grant execute on function public.contenido_bloquear_borrador(uuid, uuid) to service_role;
grant execute on function public.contenido_guardar_pregunta(uuid, uuid, uuid, jsonb, jsonb) to service_role;
grant execute on function public.contenido_quitar_pregunta(uuid, uuid) to service_role;
grant execute on function public.contenido_ordenar_preguntas(uuid, uuid[]) to service_role;
grant execute on function public.contenido_descartar_evaluacion(uuid) to service_role;
grant execute on function public.contenido_descartar_programa(uuid) to service_role;

grant select, insert, update, delete on all tables in schema public to service_role;
