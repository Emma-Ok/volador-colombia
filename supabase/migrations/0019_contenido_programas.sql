-- 0019 · Editor de programas del gestor de contenido (/admin/contenido/programas).
--
-- El responsable SST edita el BORRADOR del programa (0016–0017): orden (subir/bajar), obligatoria, textos, el curso
-- y los pasos de cada módulo, la configuración de los requisitos de documentos del contratista (vigencia en días,
-- "No poseo", vacunas y dosis) y agrega/quita actividades de formatos existentes y de requisitos del catálogo.
-- Cada función exige que la actividad (o la sección) pertenezca a un programa en borrador: si no, P0002 (igual que
-- 0017), y el backend responde que el borrador cambió. Así una versión publicada jamás se modifica.
--
-- Además se relajan dos restricciones de 0013 para que la configuración por versión sea posible:
-- - `contratista_requisitos.fecha_vigencia` ya no es exclusiva de la seguridad social (vigencia en días);
-- - las vacunas admiten hasta 5 dosis.

alter table public.contratista_requisitos drop constraint contratista_requisitos_vigencia;
alter table public.contratista_archivos drop constraint contratista_archivos_dosis_check;
alter table public.contratista_archivos add constraint contratista_archivos_dosis_check check (dosis between 1 and 5);

-- Configuración de un documento: vigencia (1–3650 días), "No poseo" (booleano) y dosis por vacuna (1–5).
alter table public.actividades add constraint actividades_documento_config check (
  tipo <> 'documento'
  or (
    (not config ? 'vigencia_dias' or jsonb_typeof(config -> 'vigencia_dias') = 'null'
      or (jsonb_typeof(config -> 'vigencia_dias') = 'number' and (config ->> 'vigencia_dias')::numeric between 1 and 3650))
    and (not config ? 'permite_no_posee' or jsonb_typeof(config -> 'permite_no_posee') = 'boolean')
    and (not config ? 'dosis' or jsonb_typeof(config -> 'dosis') in ('null', 'object'))
  )
);

-- Sección o actividad de un borrador; si no, P0002.
create function public.contenido_programa_borrador_de_seccion(p_seccion_id uuid)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_programa uuid;
begin
  select p.id into v_programa
  from public.secciones s
  join public.programas p on p.id = s.programa_id
  where s.id = p_seccion_id and p.estado = 'borrador';
  if v_programa is null then
    raise exception 'contenido: la sección no es de un borrador' using errcode = 'P0002';
  end if;
  return v_programa;
end;
$$;

-- Edita los datos de una actividad del borrador (el orden y la sección se cambian con las otras funciones).
-- `p_config` / `p_curso_id` nulos conservan los actuales (un formato solo cambia sus textos); descripción vacía = null.
create function public.contenido_editar_actividad(
  p_actividad_id uuid,
  p_titulo       text,
  p_descripcion  text,
  p_obligatoria  boolean,
  p_config       jsonb default null,
  p_curso_id     uuid default null
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_seccion uuid;
begin
  select seccion_id into v_seccion from public.actividades where id = p_actividad_id for update;
  if v_seccion is null then
    raise exception 'contenido: la actividad no existe' using errcode = 'P0002';
  end if;
  perform public.contenido_programa_borrador_de_seccion(v_seccion);
  update public.actividades
  set titulo = p_titulo, descripcion = nullif(btrim(p_descripcion), ''), obligatoria = p_obligatoria,
      config = coalesce(p_config, config), curso_id = coalesce(p_curso_id, curso_id)
  where id = p_actividad_id;
end;
$$;

-- Sube (-1) o baja (+1) la actividad dentro de su sección intercambiando el orden con la vecina.
-- `false` si ya está en el extremo.
create function public.contenido_mover_actividad(p_actividad_id uuid, p_direccion integer)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_actividad public.actividades%rowtype;
  v_vecina    public.actividades%rowtype;
  v_temporal  integer;
begin
  if p_direccion not in (-1, 1) then
    raise exception 'contenido: dirección inválida' using errcode = '22023';
  end if;
  select * into v_actividad from public.actividades where id = p_actividad_id for update;
  if v_actividad.id is null then
    raise exception 'contenido: la actividad no existe' using errcode = 'P0002';
  end if;
  perform public.contenido_programa_borrador_de_seccion(v_actividad.seccion_id);

  select * into v_vecina
  from public.actividades
  where seccion_id = v_actividad.seccion_id
    and case when p_direccion < 0 then orden < v_actividad.orden else orden > v_actividad.orden end
  order by case when p_direccion < 0 then -orden else orden end
  limit 1
  for update;
  if v_vecina.id is null then return false; end if;

  -- unique (seccion_id, orden) no es diferible: se pasa por un orden libre.
  select max(orden) + 1 into v_temporal from public.actividades where seccion_id = v_actividad.seccion_id;
  update public.actividades set orden = v_temporal where id = v_actividad.id;
  update public.actividades set orden = v_actividad.orden where id = v_vecina.id;
  update public.actividades set orden = v_vecina.orden where id = v_actividad.id;
  return true;
end;
$$;

-- Agrega una actividad al final de una sección del borrador. `p_clave` conserva la identidad de una actividad que
-- existió en otra versión (el avance de quien ya la hizo sigue contando); `null` = actividad nueva.
create function public.contenido_agregar_actividad(
  p_seccion_id  uuid,
  p_tipo        text,
  p_titulo      text,
  p_config      jsonb,
  p_codigo      text default null,
  p_descripcion text default null,
  p_formato_id  uuid default null,
  p_clave       uuid default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_programa uuid;
  v_id       uuid;
begin
  if p_tipo not in ('formato', 'documento') then
    raise exception 'contenido: solo se agregan formatos y documentos' using errcode = '22023';
  end if;
  v_programa := public.contenido_programa_borrador_de_seccion(p_seccion_id);
  perform 1 from public.secciones where id = p_seccion_id for update;
  if p_clave is not null and exists (
    select 1 from public.actividades a join public.secciones s on s.id = a.seccion_id
    where s.programa_id = v_programa and a.clave = p_clave
  ) then
    raise exception 'contenido: la actividad ya está en el programa' using errcode = '23505';
  end if;
  insert into public.actividades (seccion_id, tipo, titulo, codigo, descripcion, config, formato_id, orden, obligatoria, clave)
  values (
    p_seccion_id, p_tipo, p_titulo, p_codigo, p_descripcion, p_config, p_formato_id,
    coalesce((select max(orden) from public.actividades where seccion_id = p_seccion_id), 0) + 1,
    true,
    coalesce(p_clave, gen_random_uuid())
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- Quita una actividad del borrador y cierra el hueco del orden. Si otra actividad depende de ella (`depende_de` o
-- la asistencia que la sigue), 23503: primero hay que quitar esa.
create function public.contenido_quitar_actividad(p_actividad_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_actividad public.actividades%rowtype;
  r           record;
begin
  select * into v_actividad from public.actividades where id = p_actividad_id for update;
  if v_actividad.id is null then
    raise exception 'contenido: la actividad no existe' using errcode = 'P0002';
  end if;
  perform public.contenido_programa_borrador_de_seccion(v_actividad.seccion_id);
  if exists (
    select 1 from public.actividades
    where depende_de = p_actividad_id
       or (tipo = 'asistencia' and config ->> 'actividad_origen_id' = p_actividad_id::text)
  ) then
    raise exception 'contenido: otra actividad depende de esta' using errcode = '23503';
  end if;
  delete from public.actividades where id = p_actividad_id;
  for r in
    select id, orden from public.actividades
    where seccion_id = v_actividad.seccion_id and orden > v_actividad.orden
    order by orden
  loop
    update public.actividades set orden = r.orden - 1 where id = r.id;
  end loop;
end;
$$;

revoke execute on function public.contenido_programa_borrador_de_seccion(uuid) from public, anon, authenticated;
revoke execute on function public.contenido_editar_actividad(uuid, text, text, boolean, jsonb, uuid) from public, anon, authenticated;
revoke execute on function public.contenido_mover_actividad(uuid, integer) from public, anon, authenticated;
revoke execute on function public.contenido_agregar_actividad(uuid, text, text, jsonb, text, text, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.contenido_quitar_actividad(uuid) from public, anon, authenticated;
grant execute on function public.contenido_programa_borrador_de_seccion(uuid) to service_role;
grant execute on function public.contenido_editar_actividad(uuid, text, text, boolean, jsonb, uuid) to service_role;
grant execute on function public.contenido_mover_actividad(uuid, integer) to service_role;
grant execute on function public.contenido_agregar_actividad(uuid, text, text, jsonb, text, text, uuid, uuid) to service_role;
grant execute on function public.contenido_quitar_actividad(uuid) to service_role;

-- ── Seguridad (igual que 0001–0018) ──────────────────────────────────────────────────────────────────────────
revoke truncate, references, trigger on all tables in schema public from service_role;
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
