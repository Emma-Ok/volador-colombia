-- 0006 · Endurecimiento (QA): límite de intentos del login del trabajador y datos mínimos en la auditoría.
--
-- 1. `login_eventos`: cada login fallido del trabajador (cédula o código de empresa que no existen) guarda el
--    SHA-256 de la IP de origen (no la IP en claro, ni la cédula probada). El backend cuenta los fallos de esa IP
--    en la ventana (REGLAS_PROGRESO.ventanaLoginMinutos) y responde 429 al superar el máximo: evita enumerar
--    cédulas por fuerza bruta con el código de empresa (que es público: va en el QR).
-- 2. `audit_log`: la cédula se guarda enmascarada (`****0777`) desde el backend; aquí se enmascara lo ya
--    registrado. La revocación guarda el id del certificado (no su código).
--
-- Seguridad igual que 0001–0005: RLS sin políticas, privilegios solo para service_role.

create table public.login_eventos (
  id         uuid primary key default gen_random_uuid(),
  -- SHA-256 (hex) de la IP (`CF-Connecting-IP`); 64 caracteres.
  clave_hash text not null check (char_length(clave_hash) = 64),
  created_at timestamptz not null default now()
);
create index login_eventos_clave_created_idx on public.login_eventos (clave_hash, created_at);
create index login_eventos_created_idx on public.login_eventos (created_at);

comment on table public.login_eventos is
  'Logins fallidos del trabajador por SHA-256 de la IP (límite anti fuerza bruta). Se purgan a las 24 h.';

-- ── audit_log: enmascarar cédulas ya registradas ─────────────────────────────────────────────────────────────
update public.audit_log
set detalle = detalle || jsonb_build_object('cedula', '****' || right(detalle ->> 'cedula', 4))
where detalle ? 'cedula' and detalle ->> 'cedula' not like '****%';

update public.audit_log
set detalle = detalle || jsonb_build_object('cedulaAnterior', '****' || right(detalle ->> 'cedulaAnterior', 4))
where detalle ? 'cedulaAnterior' and detalle ->> 'cedulaAnterior' not like '****%';

-- Revocaciones anteriores: el código del certificado pasa a su id.
update public.audit_log a
set entidad_id = c.id::text
from public.certificados c
where a.entidad = 'certificado' and a.accion = 'revocar_certificado' and a.entidad_id = c.codigo;

-- ── Seguridad ────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.login_eventos enable row level security;

revoke truncate, references, trigger on all tables in schema public from service_role;
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
