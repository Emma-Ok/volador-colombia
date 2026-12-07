-- 0022 · Subida idempotente de soportes del contratista.
--
-- Con poca señal, el servidor puede guardar el archivo y la respuesta perderse: el celular muestra "No se pudo
-- enviar" y el contratista reintenta. El navegador manda una clave (`Idempotency-Key`, UUID) por archivo elegido y
-- la repite en cada reintento; si ya hay un archivo con esa clave, el servidor responde con el estado actual sin
-- guardar otro. La clave es por trabajador (índice único parcial: los archivos anteriores quedan con null).

alter table public.contratista_archivos add column if not exists clave_idempotencia uuid;

create unique index if not exists contratista_archivos_clave_idx
  on public.contratista_archivos (trabajador_id, clave_idempotencia)
  where clave_idempotencia is not null;

comment on column public.contratista_archivos.clave_idempotencia is
  'Clave de la subida (Idempotency-Key del navegador): un reintento con la misma clave no crea otro archivo.';

grant select, insert, update, delete on all tables in schema public to service_role;
