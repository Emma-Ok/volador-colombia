-- 0018 · Videos del gestor de contenido (Cloudflare Stream).
--
-- El responsable SST sube el video directo a Stream (direct creator upload: el navegador envía el archivo a la URL
-- de un solo uso que pide el backend; nunca pasa por el Worker) o pega un Video ID a mano. Aquí queda el registro:
-- el uid de Stream, su estado (procesando → listo), la duración, la miniatura y el % mínimo de visualización.
-- `cursos.video_id` asigna el video al módulo (curso): el reproductor y el seguimiento usan su duración y su %.
--
-- Seguridad igual que 0001–0017: RLS sin políticas y privilegios solo para service_role.

create table public.videos (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresas (id) on delete restrict,
  titulo            text not null check (char_length(titulo) between 1 and 200),
  -- uid de Cloudflare Stream (32 hex).
  stream_uid        text not null check (stream_uid ~ '^[a-f0-9]{32}$'),
  -- subiendo: URL entregada, sin archivo · procesando: Stream lo codifica · listo · error.
  estado            text not null default 'subiendo' check (estado in ('subiendo', 'procesando', 'listo', 'error')),
  duracion_seg      integer check (duracion_seg > 0),
  miniatura_url     text check (miniatura_url is null or miniatura_url ~ '^https://'),
  porcentaje_minimo smallint not null default 95 check (porcentaje_minimo between 50 and 100),
  -- subida (direct creator upload) o manual (Video ID pegado por el admin).
  origen            text not null check (origen in ('subida', 'manual')),
  creado_por        uuid references public.admins (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (empresa_id, stream_uid),
  -- Solo un video con duración conocida sirve para medir el % visto.
  constraint videos_listo_con_duracion check (estado <> 'listo' or duracion_seg is not null)
);
alter table public.videos enable row level security;
create index videos_empresa_idx on public.videos (empresa_id, created_at desc);
create index videos_creado_por_idx on public.videos (creado_por);

alter table public.cursos add column video_id uuid references public.videos (id) on delete restrict;
create index cursos_video_idx on public.cursos (video_id);

-- ── Seguridad (igual que 0001–0017) ──────────────────────────────────────────────────────────────────────────
revoke truncate, references, trigger on all tables in schema public from service_role;
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
