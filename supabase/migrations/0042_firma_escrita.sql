-- 0042 · Firma escrita como alternativa al trazo en los formatos digitales.
--
-- `firma_tipo`: `trazo` (recuadro, lo de siempre y el valor de todo lo ya firmado) o `escrita` (nombre escrito que
-- vale como firma electrónica). `firma_nombre`: el nombre aceptado, solo en la escrita. La fecha y hora, la IP
-- (ip_hash) y el user agent ya se guardan en cada respuesta. Agregar columnas con valor por omisión no dispara el
-- trigger que impide editar las respuestas: lo ya firmado no cambia.

alter table public.formatos_respuestas add column if not exists firma_tipo text not null default 'trazo';
alter table public.formatos_respuestas add column if not exists firma_nombre text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'formatos_respuestas_firma_tipo_check') then
    alter table public.formatos_respuestas
      add constraint formatos_respuestas_firma_tipo_check
      check (firma_tipo in ('trazo', 'escrita') and (firma_tipo = 'escrita') = (firma_nombre is not null and btrim(firma_nombre) <> ''));
  end if;
end $$;

grant select, insert, update, delete on all tables in schema public to service_role;
