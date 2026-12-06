-- Datos de prueba (solo entorno dev). Idempotente: se puede ejecutar varias veces.
-- No es una migración: no debe llegar a producción.

with empresa as (
  insert into public.empresas (nombre, nit, codigo_acceso, responsable_sst, representante_legal)
  values ('Volador Colombia SAS', '900.123.456-7', 'VOLADOR', 'Carolina Muñoz Peña', 'Jorge Iván Rodríguez')
  on conflict (codigo_acceso) do update
    set nombre = excluded.nombre,
        nit = excluded.nit,
        responsable_sst = excluded.responsable_sst,
        representante_legal = excluded.representante_legal
  returning id
),
curso as (
  -- Video público de prueba: tráiler de Sintel (W3C, 4,4 MB). Duración real 52,209 s (caja `mvhd` del MP4).
  insert into public.cursos (empresa_id, titulo, subtitulo, video_url, duracion_seg, porcentaje_minimo)
  select empresa.id,
         'Tu trabajo tiene riesgos.',
         'Tu voz puede evitar el próximo accidente.',
         'https://media.w3.org/2010/05/sintel/trailer.mp4',
         52,
         95
  from empresa
  where not exists (
    select 1 from public.cursos c where c.empresa_id = empresa.id and c.titulo = 'Tu trabajo tiene riesgos.'
  )
  returning id
)
-- Trabajador de prueba (nombre y cargo con tildes y ñ).
insert into public.trabajadores (empresa_id, cedula, nombre, cargo, tipo)
select empresa.id, t.cedula, t.nombre, t.cargo, t.tipo
from empresa
cross join (
  values
    ('123456789', 'Andrés Felipe Castañeda', 'Auxiliar de Gestión SST', 'Trabajador')
) as t (cedula, nombre, cargo, tipo)
on conflict (empresa_id, cedula) do update
  set nombre = excluded.nombre, cargo = excluded.cargo, tipo = excluded.tipo;

