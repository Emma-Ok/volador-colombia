-- 0043 · El cierre de un intento de evaluación, en una sola transacción.
--
-- Antes, la API guardaba las respuestas y después cerraba el intento, en dos peticiones. Si la segunda fallaba, el
-- intento quedaba abierto con respuestas: la persona no podía enviarlo (409) ni abrir otro. Ahora se guarda todo o nada.
--
-- Un intento que ya quedó a medias se recupera al volver a enviarlo: sus respuestas nunca se calificaron (el intento
-- sigue abierto), así que se reemplazan por las nuevas. Las de un intento cerrado no se tocan.
--
-- No cambia datos ni tablas. Va ANTES del Worker que la usa; el Worker anterior sigue funcionando con ella aplicada.

-- `p_respuestas`: [{"pregunta_id": uuid, "opcion_id": uuid | null, "detalle": {…}, "correcta": bool | null}, …]
-- `false` si el intento no existe, está archivado o ya se cerró (también si otra petición lo cerró primero).
create or replace function public.evaluacion_cerrar_intento(
  p_intento_id uuid, p_respuestas jsonb, p_puntaje integer, p_total integer, p_aprobado boolean, p_finalizado_at timestamptz
)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  -- El bloqueo de la fila pone en cola dos envíos simultáneos: el segundo ya lo ve cerrado.
  perform 1
  from public.intentos i
  where i.id = p_intento_id and i.finalizado_at is null and not i.archivado
  for update;
  if not found then
    return false;
  end if;

  delete from public.respuestas r where r.intento_id = p_intento_id;

  insert into public.respuestas (intento_id, pregunta_id, opcion_id, detalle, correcta)
  select p_intento_id, n.pregunta_id, n.opcion_id, n.detalle, n.correcta
  from jsonb_to_recordset(p_respuestas) as n (pregunta_id uuid, opcion_id uuid, detalle jsonb, correcta boolean);

  update public.intentos i
  set finalizado_at = p_finalizado_at, puntaje = p_puntaje, total = p_total, aprobado = p_aprobado
  where i.id = p_intento_id;

  return true;
end;
$$;

revoke execute on function public.evaluacion_cerrar_intento(uuid, jsonb, integer, integer, boolean, timestamptz)
  from public, anon, authenticated;
grant execute on function public.evaluacion_cerrar_intento(uuid, jsonb, integer, integer, boolean, timestamptz)
  to service_role;

grant select, insert, update, delete on all tables in schema public to service_role;
