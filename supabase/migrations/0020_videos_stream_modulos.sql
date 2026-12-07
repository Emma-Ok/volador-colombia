-- 0020 · Videos de Cloudflare Stream de los módulos (mecanismo de 0018: `videos` + `cursos.video_id`).
--
-- Registra los Video ID ya subidos a Stream (estado `listo`, origen `manual`) y los asigna al curso de cada módulo.
-- Los cursos se ubican por la actividad `modulo` de los programas (título + audiencia), así sirve en dev y en QA
-- sin depender de UUID. Duración (s, redondeada hacia arriba) leída de los manifiestos HLS de Stream el 2026-12-07.
-- Idempotente: el video no se duplica (`unique (empresa_id, stream_uid)`) y reasignar deja el mismo valor; correrla
-- dos veces no cambia nada.
-- Sin cambios de esquema ni de privilegios.

with asignaciones (actividad, audiencia, stream_uid, duracion_seg) as (
  values
    ('Inducción y reinducción SG-SST',         'trabajador',  'c12732ed5412da941140bb30d3587aa6', 385),
    ('Inducción de seguridad para visitantes', 'contratista', 'c12732ed5412da941140bb30d3587aa6', 385),
    ('Socialización de peligros y controles',  'trabajador',  '88f87b3d4953fcb31d6e8f2fee28686b', 410),
    ('Socialización de políticas',             'trabajador',  '22dd4ec4a71fc834ff2e1434362bff94', 420)
),
cursos_modulo as (
  select distinct a.curso_id, c.empresa_id, c.porcentaje_minimo, x.actividad, x.stream_uid, x.duracion_seg
  from asignaciones x
  join public.actividades a on a.tipo = 'modulo' and a.titulo = x.actividad
  join public.secciones s on s.id = a.seccion_id
  join public.programas p on p.id = s.programa_id and p.audiencia = x.audiencia
  join public.cursos c on c.id = a.curso_id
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
  and c.video_id is distinct from v.id;
