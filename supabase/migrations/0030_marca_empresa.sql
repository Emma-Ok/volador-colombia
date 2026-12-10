-- 0030 · Logo, firmas y cargos de los firmantes en los certificados y formatos.
--
-- Hasta ahora `empresas` guardaba direcciones web (`logo_url`, `firma_*_url`): la firma quedaba en una dirección
-- pública y un certificado regenerado tomaba la imagen del momento. Ahora los archivos van en un bucket privado y
-- `empresas` guarda su ruta. Cada cambio sube un archivo con nombre nuevo (los anteriores se conservan) y el
-- certificado copia en `certificados.datos` las rutas con las que se emitió: cambiar un logo o una firma solo aplica
-- a los nuevos. Las columnas `*_url` quedan sin uso (no se borran).
--
-- Notificación `certificado_sin_imagen`: la crea el backend cuando un certificado sale sin el logo o alguna firma.
-- No tiene regla en `notificacion_reglas` a propósito: siempre es de prioridad alta y no se puede apagar.
--
-- Idempotente.

-- ── 1. Empresa: rutas de las imágenes y cargo de cada firmante ───────────────────────────────────────────────
alter table public.empresas add column if not exists logo_path text;
alter table public.empresas add column if not exists firma_sst_path text;
alter table public.empresas add column if not exists firma_representante_path text;
alter table public.empresas add column if not exists responsable_sst_cargo text;
alter table public.empresas add column if not exists representante_legal_cargo text;

comment on column public.empresas.logo_path is 'Ruta en el bucket privado empresa-marca. Certificados y formatos nuevos.';
comment on column public.empresas.firma_sst_path is 'Ruta en el bucket privado empresa-marca. Solo certificados nuevos.';
comment on column public.empresas.firma_representante_path is 'Ruta en el bucket privado empresa-marca. Solo certificados nuevos.';
comment on column public.empresas.responsable_sst_cargo is 'Cargo que va bajo el nombre del responsable SST en el certificado.';
comment on column public.empresas.representante_legal_cargo is 'Cargo que va bajo el nombre del representante legal en el certificado.';
comment on column public.empresas.logo_url is 'Sin uso desde la 0030 (ver logo_path).';
comment on column public.empresas.firma_sst_url is 'Sin uso desde la 0030 (ver firma_sst_path).';
comment on column public.empresas.firma_representante_url is 'Sin uso desde la 0030 (ver firma_representante_path).';

alter table public.empresas drop constraint if exists empresas_cargos_check;
alter table public.empresas add constraint empresas_cargos_check check (
  (responsable_sst_cargo is null or (btrim(responsable_sst_cargo) <> '' and char_length(responsable_sst_cargo) <= 80))
  and (representante_legal_cargo is null
       or (btrim(representante_legal_cargo) <> '' and char_length(representante_legal_cargo) <= 80)));

-- Las rutas siempre quedan en la carpeta de la propia empresa.
alter table public.empresas drop constraint if exists empresas_marca_path_check;
alter table public.empresas add constraint empresas_marca_path_check check (
  (logo_path is null or starts_with(logo_path, id::text || '/'))
  and (firma_sst_path is null or starts_with(firma_sst_path, id::text || '/'))
  and (firma_representante_path is null or starts_with(firma_representante_path, id::text || '/')));

-- Cargo de la responsable SST de Volador (QA). En las demás bases no hay coincidencia y no cambia nada.
update public.empresas
set responsable_sst_cargo = 'Coordinadora SG-SST'
where codigo_acceso = 'VOLADOR' and responsable_sst like 'Eliana Bustamante Aguilar%' and responsable_sst_cargo is null;

-- ── 2. Bucket privado (sin políticas: solo la service role) ──────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('empresa-marca', 'empresa-marca', false, 512000, array['image/png', 'image/jpeg'])
on conflict (id) do nothing;

-- ── 3. Notificación del certificado sin logo o sin firma ─────────────────────────────────────────────────────
alter table public.notificaciones drop constraint if exists notificaciones_evento_check;
alter table public.notificaciones add constraint notificaciones_evento_check check (evento in (
  'reporte_riesgo_nuevo', 'evaluacion_reprobada_max_intentos', 'certificado_emitido',
  'formato_firmado', 'inscripcion_estancada', 'reporte_condicion_nuevo', 'certificado_sin_imagen'));

-- ── Seguridad (igual que las demás) ──────────────────────────────────────────────────────────────────────────
grant select, insert, update, delete on all tables in schema public to service_role;
