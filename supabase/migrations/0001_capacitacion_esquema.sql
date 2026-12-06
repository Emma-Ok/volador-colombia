-- 0001 · Capacitaciones obligatorias (Fase 1): empresas, trabajadores, cursos, progreso del video y sesiones.
--
-- Acceso: SOLO el backend (Worker `volador-api`) con la service role. La Data API no expone nada a
-- `anon` ni `authenticated`: RLS habilitado en todas las tablas y sin políticas (deny-all para esos roles).

-- ── empresas ─────────────────────────────────────────────────────────────────────────────────────────────────
create table public.empresas (
  id                  uuid primary key default gen_random_uuid(),
  nombre              text not null,
  nit                 text,
  -- Código que el trabajador escribe (o llega por QR, ?empresa=CODIGO). Se guarda en mayúsculas.
  codigo_acceso       text not null unique check (codigo_acceso = upper(btrim(codigo_acceso)) and codigo_acceso <> ''),
  responsable_sst     text,
  representante_legal text,
  created_at          timestamptz not null default now()
);

-- ── trabajadores ─────────────────────────────────────────────────────────────────────────────────────────────
create table public.trabajadores (
  id         uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete restrict,
  cedula     text not null check (cedula ~ '^[0-9]{5,15}$'),
  nombre     text not null,
  cargo      text,
  tipo       text check (tipo in ('Trabajador', 'Contratista')),
  created_at timestamptz not null default now(),
  -- También es el índice de la FK `empresa_id` (columna inicial) y el de la búsqueda del login.
  unique (empresa_id, cedula)
);

-- ── cursos ───────────────────────────────────────────────────────────────────────────────────────────────────
create table public.cursos (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresas (id) on delete restrict,
  titulo            text not null,
  subtitulo         text,
  video_url         text not null,
  duracion_seg      integer not null check (duracion_seg > 0),
  porcentaje_minimo integer not null default 95 check (porcentaje_minimo between 1 and 100),
  activo            boolean not null default true,
  created_at        timestamptz not null default now()
);
create index cursos_empresa_id_idx on public.cursos (empresa_id);

-- ── progreso_video ───────────────────────────────────────────────────────────────────────────────────────────
-- Evidencia de la capacitación: no se borra en cascada al borrar el trabajador o el curso.
create table public.progreso_video (
  id              uuid primary key default gen_random_uuid(),
  trabajador_id   uuid not null references public.trabajadores (id) on delete restrict,
  curso_id        uuid not null references public.cursos (id) on delete restrict,
  segundos_vistos integer not null default 0 check (segundos_vistos >= 0),
  max_posicion    integer not null default 0 check (max_posicion >= 0),
  porcentaje      numeric(5, 2) not null default 0 check (porcentaje between 0 and 100),
  completado_at   timestamptz,
  -- Ancla del anti-trampa (delta ≤ segundos desde la última actualización + 5) y del control de concurrencia
  -- optimista: el backend actualiza con `where updated_at = <valor leído>`.
  updated_at      timestamptz not null default now(),
  -- También es el índice de la FK `trabajador_id` (columna inicial).
  unique (trabajador_id, curso_id)
);
create index progreso_video_curso_id_idx on public.progreso_video (curso_id);

-- ── sesiones ─────────────────────────────────────────────────────────────────────────────────────────────────
-- Solo se guarda el SHA-256 del token (hex); el token en claro vive únicamente en la cookie httpOnly.
create table public.sesiones (
  id            uuid primary key default gen_random_uuid(),
  trabajador_id uuid not null references public.trabajadores (id) on delete cascade,
  token_hash    text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at    timestamptz not null,
  created_at    timestamptz not null default now()
);
create index sesiones_trabajador_id_idx on public.sesiones (trabajador_id);

-- ── Seguridad ────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.empresas       enable row level security;
alter table public.trabajadores   enable row level security;
alter table public.cursos         enable row level security;
alter table public.progreso_video enable row level security;
alter table public.sesiones       enable row level security;

-- Sin políticas: `anon` y `authenticated` no tienen privilegios ni filas visibles. La service role omite RLS.
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
