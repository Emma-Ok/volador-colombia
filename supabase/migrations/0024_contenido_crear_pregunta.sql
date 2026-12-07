-- 0024 · Crear una pregunta del borrador sin pasar un id nulo.
--
-- `contenido_guardar_pregunta` (0023) crea si `p_pregunta_id` es null, pero los tipos generados de Supabase
-- declaran todos los argumentos como no nulos. Esta función, sin `p_pregunta_id`, es la que usa el backend para
-- crear; `contenido_guardar_pregunta` queda para reemplazar una existente. Misma transacción, mismo bloqueo.

create or replace function public.contenido_crear_pregunta(p_version_id uuid, p_curso_id uuid, p_fila jsonb, p_opciones jsonb)
returns uuid
language plpgsql
set search_path = ''
as $$
begin
  return public.contenido_guardar_pregunta(p_version_id, p_curso_id, null, p_fila, p_opciones);
end;
$$;

revoke execute on function public.contenido_crear_pregunta(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.contenido_crear_pregunta(uuid, uuid, jsonb, jsonb) to service_role;

grant select, insert, update, delete on all tables in schema public to service_role;
