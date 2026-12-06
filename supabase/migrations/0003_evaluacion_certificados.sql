-- 0003 · Fase 2: evaluación dentro de la app (intentos limitados) y certificado PDF con QR de verificación.
--
-- La calificación la hace SOLO el backend: `opciones.es_correcta` nunca sale hacia el navegador.
-- El certificado es inmutable: `certificados.datos` guarda una copia (snapshot) de lo que se certificó; los cambios
-- posteriores en empresas, trabajadores o cursos no lo alteran (lo hace cumplir el trigger de abajo).

-- ── cursos: reglas de la evaluación ──────────────────────────────────────────────────────────────────────────
alter table public.cursos
  add column preguntas_por_intento integer not null default 10 check (preguntas_por_intento > 0),
  add column nota_minima           integer not null default 8  check (nota_minima > 0),
  add column max_intentos          integer not null default 3  check (max_intentos > 0),
  -- Paso 3 (identificación de peligros, Fase 3). En false el flujo salta de la evaluación al certificado.
  add column requiere_peligros     boolean not null default false,
  add constraint cursos_nota_minima_alcanzable check (nota_minima <= preguntas_por_intento);

-- ── empresas: imágenes del certificado (URLs https; opcionales) ──────────────────────────────────────────────
alter table public.empresas
  add column firma_sst_url           text,
  add column firma_representante_url text,
  add column logo_url                text;

-- ── preguntas ────────────────────────────────────────────────────────────────────────────────────────────────
create table public.preguntas (
  id        uuid primary key default gen_random_uuid(),
  curso_id  uuid not null references public.cursos (id) on delete restrict,
  enunciado text not null check (btrim(enunciado) <> ''),
  -- Orden de referencia para administrarlas (el backend las elige y baraja al azar en cada intento).
  orden     integer,
  -- Desactivar en lugar de borrar conserva el historial de intentos y respuestas.
  activa    boolean not null default true
);
create index preguntas_curso_id_idx on public.preguntas (curso_id);

-- ── opciones ─────────────────────────────────────────────────────────────────────────────────────────────────
create table public.opciones (
  id          uuid primary key default gen_random_uuid(),
  pregunta_id uuid not null references public.preguntas (id) on delete restrict,
  texto       text not null check (btrim(texto) <> ''),
  es_correcta boolean not null default false
);
create index opciones_pregunta_id_idx on public.opciones (pregunta_id);
-- Como mucho una opción correcta por pregunta (que haya exactamente una lo valida además el backend).
create unique index opciones_una_correcta_idx on public.opciones (pregunta_id) where es_correcta;

-- ── intentos ─────────────────────────────────────────────────────────────────────────────────────────────────
-- Evidencia de la capacitación: no se borra en cascada con el trabajador ni con el curso.
create table public.intentos (
  id            uuid primary key default gen_random_uuid(),
  trabajador_id uuid not null references public.trabajadores (id) on delete restrict,
  curso_id      uuid not null references public.cursos (id) on delete restrict,
  -- Preguntas elegidas al azar al abrir el intento, en el orden en que se muestran.
  preguntas_ids uuid[] not null check (cardinality(preguntas_ids) > 0),
  iniciado_at   timestamptz not null default now(),
  finalizado_at timestamptz,
  puntaje       integer check (puntaje >= 0),
  total         integer check (total > 0),
  aprobado      boolean,
  -- Al agotar los intentos sin aprobar se archivan (y se reinicia el video): solo cuentan los no archivados.
  archivado     boolean not null default false,
  -- Abierto = sin calificar; cerrado = con puntaje, total y resultado.
  constraint intentos_cierre_completo check (
    (finalizado_at is null and puntaje is null and total is null and aprobado is null)
    or (finalizado_at is not null and puntaje is not null and total is not null and aprobado is not null and puntaje <= total)
  )
);
-- Intentos del trabajador por curso (y índice de la FK `trabajador_id`).
create index intentos_trabajador_curso_idx on public.intentos (trabajador_id, curso_id);
create index intentos_curso_id_idx on public.intentos (curso_id);
-- Un solo intento abierto por trabajador y curso (dos clics a la vez no abren dos intentos).
create unique index intentos_uno_abierto_idx on public.intentos (trabajador_id, curso_id)
  where finalizado_at is null and not archivado;

-- ── respuestas ───────────────────────────────────────────────────────────────────────────────────────────────
create table public.respuestas (
  id          uuid primary key default gen_random_uuid(),
  intento_id  uuid not null references public.intentos (id) on delete restrict,
  pregunta_id uuid not null references public.preguntas (id) on delete restrict,
  opcion_id   uuid not null references public.opciones (id) on delete restrict,
  -- También es el índice de la FK `intento_id` (columna inicial) y evita calificar dos veces el mismo intento.
  unique (intento_id, pregunta_id)
);
create index respuestas_pregunta_id_idx on public.respuestas (pregunta_id);
create index respuestas_opcion_id_idx on public.respuestas (opcion_id);

-- ── certificados ─────────────────────────────────────────────────────────────────────────────────────────────
create table public.certificados (
  id            uuid primary key default gen_random_uuid(),
  -- 'VC-' + año + '-' + 8 caracteres sin ambiguos (sin 0/O/1/I). Es el dato del QR de verificación.
  codigo        text not null unique check (codigo ~ '^VC-[0-9]{4}-[A-HJ-NP-Z2-9]{8}$'),
  trabajador_id uuid not null references public.trabajadores (id) on delete restrict,
  curso_id      uuid not null references public.cursos (id) on delete restrict,
  intento_id    uuid not null references public.intentos (id) on delete restrict,
  emitido_at    timestamptz not null default now(),
  -- Ruta en el bucket privado `certificados`: <empresa_id>/<codigo>.pdf (null hasta que se sube el PDF).
  pdf_path      text,
  -- Snapshot inmutable: empresa, nit, nombre, cedula, cargo, tipo, curso, puntaje, total, fecha,
  -- responsable_sst, representante_legal (y requiere_peligros, que cambia el texto del certificado).
  datos         jsonb not null check (jsonb_typeof(datos) = 'object'),
  revocado      boolean not null default false,
  -- Emisión idempotente: un certificado por trabajador y curso (también es el índice de la FK `trabajador_id`).
  unique (trabajador_id, curso_id)
);
create index certificados_curso_id_idx on public.certificados (curso_id);
create index certificados_intento_id_idx on public.certificados (intento_id);

-- Inmutabilidad: tras emitirlo solo cambian `pdf_path` (al subir el PDF) y `revocado`.
create function public.certificados_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.codigo is distinct from old.codigo
     or new.trabajador_id is distinct from old.trabajador_id
     or new.curso_id is distinct from old.curso_id
     or new.intento_id is distinct from old.intento_id
     or new.emitido_at is distinct from old.emitido_at
     or new.datos is distinct from old.datos then
    raise exception 'Un certificado emitido es inmutable (solo cambian pdf_path y revocado).'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.certificados_inmutable() from public, anon, authenticated;

create trigger certificados_inmutable
  before update on public.certificados
  for each row execute function public.certificados_inmutable();

-- ── Storage: bucket privado para los PDF (sin políticas en storage.objects: solo la service role) ────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('certificados', 'certificados', false, 5242880, array['application/pdf'])
on conflict (id) do nothing;

-- ── Seguridad (igual que 0001/0002) ──────────────────────────────────────────────────────────────────────────
alter table public.preguntas    enable row level security;
alter table public.opciones     enable row level security;
alter table public.intentos     enable row level security;
alter table public.respuestas   enable row level security;
alter table public.certificados enable row level security;

-- Los privilegios por defecto vuelven a dar TRUNCATE/REFERENCES/TRIGGER a las tablas nuevas (ver 0002).
revoke truncate, references, trigger on all tables in schema public from service_role;
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
