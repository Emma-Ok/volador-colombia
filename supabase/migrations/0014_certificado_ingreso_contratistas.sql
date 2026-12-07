-- 0014 · Certificado de ingreso de contratistas (panel admin, pestaña Contratistas)
--
-- El responsable SST genera el certificado de ingreso del contratista (evaluación aprobada y cada requisito
-- aprobado o con novedad aceptada). Usa la misma tabla `certificados` (uno por trabajador y programa, snapshot
-- inmutable en `datos`, QR de verificación) con una vigencia: `vence_el` (12 meses por defecto). El snapshot añade
-- la empresa contratista y su NIT. Las alertas de vencimiento (≤ 15 días) leen `vence_el` y
-- `contratista_requisitos.fecha_vigencia`.

alter table public.certificados add column vence_el date;
comment on column public.certificados.vence_el is
  'Último día de vigencia (America/Bogota). Solo certificados de ingreso de contratistas; null = sin vencimiento.';

create index certificados_vence_el_idx on public.certificados (vence_el) where vence_el is not null;

-- La vigencia y el programa también son inmutables una vez emitido (solo cambian pdf_path y la revocación).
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
    raise exception 'Un certificado emitido es inmutable (solo cambian pdf_path y la revocación).'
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
  return new;
end;
$$;
revoke execute on function public.certificados_inmutable() from public, anon, authenticated;

-- ── Seguridad (igual que 0001–0013) ──────────────────────────────────────────────────────────────────────────
revoke truncate, references, trigger on all tables in schema public from service_role;
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
