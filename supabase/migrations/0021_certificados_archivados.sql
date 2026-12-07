-- 0021 · Renovación del certificado de ingreso de contratistas
--
-- Un certificado de ingreso vencido o revocado se archiva (`archivado_at`) y se emite uno nuevo para el mismo
-- contratista y programa. El histórico se conserva: el archivado sigue en la tabla, con su código verificable
-- (la verificación pública lo muestra no válido, porque ya estaba vencido o revocado).
-- La unicidad (trabajador, programa) pasa a contar solo los no archivados: hay a lo sumo un certificado vigente
-- por programa y cualquier número de archivados.

alter table public.certificados add column archivado_at timestamptz;
comment on column public.certificados.archivado_at is
  'Momento en que se archivó al renovarlo (solo certificados de ingreso vencidos o revocados); null = el actual.';

-- Solo se archiva un certificado que ya no vale: revocado o con vencimiento (el panel comprueba que venció).
alter table public.certificados
  add constraint certificados_archivado_sin_vigencia
    check (archivado_at is null or revocado or vence_el is not null);

drop index public.certificados_trabajador_programa_idx;
create unique index certificados_trabajador_programa_idx
  on public.certificados (trabajador_id, programa_id) where programa_id is not null and archivado_at is null;

-- Inmutable como antes; además, archivar es de una sola vía (no se desarchiva ni cambia la fecha).
create or replace function public.certificados_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.codigo is distinct from old.codigo
     or new.trabajador_id is distinct from old.trabajador_id
     or new.curso_id is distinct from old.curso_id
     or new.programa_id is distinct from old.programa_id
     or new.intento_id is distinct from old.intento_id
     or new.emitido_at is distinct from old.emitido_at
     or new.vence_el is distinct from old.vence_el
     or new.datos is distinct from old.datos then
    raise exception 'Un certificado emitido es inmutable (solo cambian pdf_path, la revocación y el archivo).'
      using errcode = 'check_violation';
  end if;
  if old.revocado and (
       not new.revocado
       or new.revocado_at is distinct from old.revocado_at
       or new.revocado_motivo is distinct from old.revocado_motivo
     ) then
    raise exception 'Un certificado revocado no se puede restablecer ni cambiar su revocación.'
      using errcode = 'check_violation';
  end if;
  if old.archivado_at is not null and new.archivado_at is distinct from old.archivado_at then
    raise exception 'Un certificado archivado no se puede desarchivar.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.certificados_inmutable() from public, anon, authenticated;

-- ── Seguridad (igual que 0001–0020) ──────────────────────────────────────────────────────────────────────────
revoke truncate, references, trigger on all tables in schema public from service_role;
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
