-- 0027 · Videos de Cloudflare Stream de los módulos en TODAS las empresas (mismo mecanismo que 0020).
--
-- La 0020 asignó los Video ID a los cursos de los módulos que existían al aplicarla. Una empresa creada después (la
-- DEMO de QA, que crea supabase/seed-qa.sql tras las migraciones) se quedó con el video de respaldo del curso
-- (`cursos.video_url`). Aquí se repite la asignación para cada empresa, ubicando los cursos por la actividad `modulo`
-- (título + audiencia) de los programas PUBLICADOS, y se suma el módulo ETV de la 0026.
--
-- Qué cambia y qué no:
-- - Solo se registra el video en `videos` (estado `listo`, origen `manual`) y se llena `cursos.video_id` cuando el
--   curso NO tiene video: un video elegido en el gestor de contenido no se reemplaza.
-- - No se modifica ninguna fila de programas, secciones, actividades, inscripciones ni avance (`progreso_video`,
--   `intentos`, `progreso_actividad`). Un curso es la misma fila en todas las versiones del programa (al copiar una
--   versión se copia `curso_id`), así que una versión archivada que comparte el curso también reproduce el video de
--   Stream, como ya pasaba con la 0020. Un video completado sigue completado (`completado_at` no cambia).
-- Duraciones (s, redondeadas hacia arriba) de los manifiestos HLS de Stream: 0020 (2026-12-07) y 0026 (2026-12-09).
-- Idempotente: el video no se duplica (`unique (empresa_id, stream_uid)`) y un curso con video no se toca; correrla
-- dos veces no cambia nada. `supabase/seed.sql` repite el bloque para una base nueva. Sin cambios de esquema.

with asignaciones (actividad, audiencia, stream_uid, duracion_seg) as (
  values
    ('Inducción y reinducción SG-SST',                       'trabajador',  'c12732ed5412da941140bb30d3587aa6', 385),
    ('Inducción de seguridad para visitantes',               'contratista', 'c12732ed5412da941140bb30d3587aa6', 385),
    ('Socialización de peligros y controles',                'trabajador',  '88f87b3d4953fcb31d6e8f2fee28686b', 410),
    ('Socialización de políticas',                           'trabajador',  '22dd4ec4a71fc834ff2e1434362bff94', 420),
    ('Prevención de enfermedades transmitidas por vectores', 'trabajador',  'df2f945a278a543d0fcc8d4f319fd8d0', 406),
    ('Prevención de enfermedades transmitidas por vectores', 'contratista', 'df2f945a278a543d0fcc8d4f319fd8d0', 406)
),
cursos_modulo as (
  select distinct a.curso_id, c.empresa_id, c.porcentaje_minimo, x.actividad, x.stream_uid, x.duracion_seg
  from asignaciones x
  join public.actividades a on a.tipo = 'modulo' and a.titulo = x.actividad
  join public.secciones s on s.id = a.seccion_id
  join public.programas p on p.id = s.programa_id and p.audiencia = x.audiencia and p.estado = 'publicado'
  join public.cursos c on c.id = a.curso_id
  where c.video_id is null
),
-- Un video por empresa y Video ID (el de inducción lo comparten trabajadores y contratistas).
videos_nuevos as (
  insert into public.videos (empresa_id, titulo, stream_uid, estado, duracion_seg, porcentaje_minimo, origen)
  select distinct on (empresa_id, stream_uid) empresa_id, actividad, stream_uid, 'listo', duracion_seg, porcentaje_minimo, 'manual'
  from cursos_modulo
  order by empresa_id, stream_uid, actividad
  -- Ya registrado a mano pero sin terminar de procesar: queda listo con su duración.
  on conflict (empresa_id, stream_uid) do update
    set estado = 'listo', duracion_seg = coalesce(public.videos.duracion_seg, excluded.duracion_seg), updated_at = now()
    where public.videos.estado <> 'listo'
  returning id, empresa_id, stream_uid
)
update public.cursos c
set video_id = v.id
from cursos_modulo m
join (
  select id, empresa_id, stream_uid from videos_nuevos
  union
  select id, empresa_id, stream_uid from public.videos
) v on v.empresa_id = m.empresa_id and v.stream_uid = m.stream_uid
where c.id = m.curso_id
  and c.video_id is null;
