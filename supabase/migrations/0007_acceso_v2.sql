-- 0007 · Acceso v2: fecha de expedición como segundo factor del trabajador y enlace mágico del admin.
--
-- 1. `trabajadores.fecha_expedicion`: fecha de expedición de la cédula. El login del trabajador exige cédula +
--    fecha (+ código de empresa). Quien no la tenga cargada NO puede entrar (sin puerta trasera): el responsable
--    SST la registra en el panel. No sale en las exportaciones CSV.
-- 2. `login_eventos`: además del SHA-256 de la IP, cada fallo guarda un HMAC-SHA256 de la cédula probada (clave
--    secreta del backend: no se puede revertir con un diccionario de cédulas), la cédula enmascarada (`****0777`)
--    y el motivo. El backend cuenta los fallos por cédula (límite propio, además del de la IP).
-- 3. `admin_enlaces`: ingreso del admin por enlace al correo con PKCE. Supabase Auth redirige a
--    `${PUBLIC_SITE_URL}/admin/auth/confirmar?solicitud=<id>&code=<auth_code>`; el backend busca aquí el
--    `code_verifier` de esa solicitud y canjea el código. La fila se BORRA al usarla (un solo uso) y vence a la
--    hora (la vigencia del enlace en Supabase Auth).
--
-- Seguridad igual que 0001–0006: RLS sin políticas, privilegios solo para service_role.

-- ── 1. Fecha de expedición ───────────────────────────────────────────────────────────────────────────────────
alter table public.trabajadores
  add column fecha_expedicion date
    constraint trabajadores_fecha_expedicion_rango check (fecha_expedicion is null or fecha_expedicion >= date '1900-01-01');

comment on column public.trabajadores.fecha_expedicion is
  'Fecha de expedición de la cédula: segundo factor del login del trabajador. NULL = no puede ingresar hasta que el responsable SST la registre. No se exporta.';

-- ── 2. Límite de fallos por cédula ───────────────────────────────────────────────────────────────────────────
alter table public.login_eventos
  add column cedula_hash text
    constraint login_eventos_cedula_hash_largo check (cedula_hash is null or char_length(cedula_hash) = 64),
  add column cedula_mascara text
    constraint login_eventos_cedula_mascara_forma check (cedula_mascara is null or cedula_mascara ~ '^\*{4}[0-9]{1,4}$'),
  add column motivo text
    constraint login_eventos_motivo_valido check (motivo is null or motivo in ('no_coincide', 'fecha_incorrecta', 'sin_fecha'));

create index login_eventos_cedula_created_idx on public.login_eventos (cedula_hash, created_at)
  where cedula_hash is not null;

comment on column public.login_eventos.cedula_hash is
  'HMAC-SHA256 (hex) de la cédula probada con una clave del backend: cuenta los fallos por cédula sin guardarla.';
comment on column public.login_eventos.cedula_mascara is 'Cédula probada, enmascarada (****0777).';
comment on column public.login_eventos.motivo is
  'no_coincide (cédula o empresa inexistente), fecha_incorrecta o sin_fecha (trabajador sin fecha de expedición).';

-- ── 3. Enlace mágico del admin (PKCE) ────────────────────────────────────────────────────────────────────────
create table public.admin_enlaces (
  -- Va en la URL de retorno (`?solicitud=`): aleatorio, no secreto por sí solo (sin el `code` no sirve).
  id            uuid primary key default gen_random_uuid(),
  email         text not null check (email = lower(email) and char_length(email) between 3 and 254),
  -- Verificador PKCE (RFC 7636: 43–128 caracteres). Sin él, el `code` del enlace no se puede canjear.
  code_verifier text not null check (char_length(code_verifier) between 43 and 128),
  expires_at    timestamptz not null,
  created_at    timestamptz not null default now()
);
create index admin_enlaces_expires_idx on public.admin_enlaces (expires_at);

comment on table public.admin_enlaces is
  'Solicitudes de ingreso del admin por enlace (PKCE). Se borran al usarse (un solo uso) y al vencer.';

-- ── Seguridad ────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.admin_enlaces enable row level security;

revoke truncate, references, trigger on all tables in schema public from service_role;
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
