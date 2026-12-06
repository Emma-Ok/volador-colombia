-- 0008 · Recorrido v2: módulos unificados.
--
-- Un módulo (`actividades.tipo = 'modulo'`) recorre un curso en una sola actividad: video (obligatorio, con el %
-- mínimo del curso) → evaluación (`config.evaluacion`) → identificación de peligros (`config.peligros`) →
-- asistencia, que se registra sola al terminar. Cada paso sigue en su tabla (progreso_video, intentos,
-- identificaciones_peligros); `progreso_actividad` materializa el módulo completo (= asistencia).
--
-- El programa de VOLADOR pasa de 12 actividades sueltas a 6: 3 formatos y 3 módulos. "Formato de evaluación"
-- (SST-FOR-093) y los "Registro de asistencia" dejan de ser ítems: la evaluación vive en el módulo de inducción y la
-- asistencia es automática. "Reporte de actos y condiciones inseguras" sigue como el botón "Reportar riesgo".
-- El programa anterior queda inactivo (no se borra: sus certificados siguen siendo válidos).
--
-- Seguridad igual que 0001–0007: RLS sin políticas, privilegios solo para service_role.

-- ── actividades: tipo `modulo` ───────────────────────────────────────────────────────────────────────────────
alter table public.actividades drop constraint actividades_tipo_check;
alter table public.actividades add constraint actividades_tipo_check
  check (tipo in ('formato', 'video', 'evaluacion', 'peligros', 'asistencia', 'enlace', 'modulo'));

alter table public.actividades drop constraint actividades_curso_segun_tipo;
alter table public.actividades add constraint actividades_curso_segun_tipo
  check ((tipo in ('video', 'evaluacion', 'peligros', 'modulo')) = (curso_id is not null));

-- modulo: {evaluacion: boolean, peligros: boolean}
alter table public.actividades add constraint actividades_modulo_con_pasos
  check (tipo <> 'modulo' or (jsonb_typeof(config -> 'evaluacion') = 'boolean' and jsonb_typeof(config -> 'peligros') = 'boolean'));

-- ── Panel admin: el curso principal también puede ser el de un módulo con evaluación ─────────────────────────
-- (misma firma y salida que 0005: admin_listar_trabajadores y admin_resumen la siguen usando).
create or replace function public.admin_estado_trabajadores(p_empresa_id uuid, p_programa_id uuid)
returns table (
  trabajador_id           uuid,
  cedula                  text,
  nombre                  text,
  cargo                   text,
  tipo                    text,
  actividades_completadas integer,
  actividades_total       integer,
  porcentaje_video        numeric,
  video_completado        boolean,
  intentos_usados         integer,
  mejor_puntaje           integer,
  total_preguntas         integer,
  peligros                boolean,
  certificado_codigo      text,
  certificado_fecha       text,
  certificado_revocado    boolean,
  estado                  text
)
language sql
stable
set search_path = ''
as $$
  with acts as (
    select a.id, a.tipo, a.curso_id, a.config, s.orden as seccion_orden, a.orden
    from public.actividades a
    join public.secciones s on s.id = a.seccion_id
    where s.programa_id = p_programa_id
  ),
  principal as (
    select acts.curso_id from acts
    where acts.tipo = 'evaluacion' or (acts.tipo = 'modulo' and (acts.config ->> 'evaluacion')::boolean)
    order by acts.seccion_orden, acts.orden limit 1
  )
  select
    t.id,
    t.cedula,
    t.nombre,
    t.cargo,
    t.tipo,
    coalesce(pa.completadas, 0)::integer,
    (select count(*) from acts)::integer,
    coalesce(p.porcentaje, 0),
    p.completado_at is not null,
    coalesce(i.usados, 0)::integer,
    i.mejor,
    i.total_mejor,
    ip.id is not null,
    c.codigo,
    c.datos ->> 'fecha',
    coalesce(c.revocado, false),
    case
      when c.id is not null and not c.revocado then 'completado'
      when coalesce(pa.registros, 0) = 0 and coalesce(pv.segundos, 0) = 0 and coalesce(i.todos, 0) = 0
           and ip.id is null and c.id is null
        then 'sin_iniciar'
      else 'en_progreso'
    end
  from public.trabajadores t
  left join lateral (
    select count(*) filter (where x.estado = 'completada') as completadas, count(*) as registros
    from public.progreso_actividad x
    where x.trabajador_id = t.id and x.actividad_id in (select acts.id from acts)
  ) pa on true
  left join public.progreso_video p on p.trabajador_id = t.id and p.curso_id = (select principal.curso_id from principal)
  left join lateral (
    select sum(v.segundos_vistos) as segundos
    from public.progreso_video v
    where v.trabajador_id = t.id and v.curso_id in (select acts.curso_id from acts where acts.curso_id is not null)
  ) pv on true
  left join lateral (
    select
      -- Intentos que cuentan para el límite: cerrados y no archivados.
      count(*) filter (where not x.archivado and x.finalizado_at is not null) as usados,
      count(*) as todos,
      max(x.puntaje) as mejor,
      (array_agg(x.total order by x.puntaje desc nulls last))[1] as total_mejor
    from public.intentos x
    where x.trabajador_id = t.id and x.curso_id = (select principal.curso_id from principal)
  ) i on true
  left join public.identificaciones_peligros ip
    on ip.trabajador_id = t.id and ip.curso_id = (select principal.curso_id from principal)
  left join public.certificados c on c.trabajador_id = t.id and c.programa_id = p_programa_id
  where t.empresa_id = p_empresa_id
$$;
revoke execute on function public.admin_estado_trabajadores(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_estado_trabajadores(uuid, uuid) to service_role;

-- ── Programa v2 de VOLADOR: 3 formatos + 3 módulos ───────────────────────────────────────────────────────────
-- Solo si existe la empresa VOLADOR con su curso (dev). Idempotente: no hace nada si el programa activo ya tiene
-- módulos. `seed.sql` repite este bloque para una base nueva.
do $$
declare
  v_empresa    uuid;
  v_curso      uuid;
  v_peligros_c uuid;
  v_politicas  uuid;
  v_programa   uuid;
  v_formatos   uuid;
  v_modulos    uuid;
  -- Video público de prueba (tráiler de Sintel, W3C): el mismo del curso principal.
  c_video      constant text := 'https://media.w3.org/2010/05/sintel/trailer.mp4';
begin
  select e.id into v_empresa from public.empresas e where e.codigo_acceso = 'VOLADOR';
  if v_empresa is null then return; end if;
  select c.id into v_curso from public.cursos c where c.empresa_id = v_empresa and c.titulo = 'Tu trabajo tiene riesgos.';
  if v_curso is null then return; end if;
  -- Ya migrado: el programa activo tiene módulos.
  if exists (
    select 1 from public.programas p
    join public.secciones s on s.programa_id = p.id
    join public.actividades a on a.seccion_id = s.id
    where p.empresa_id = v_empresa and p.activo and a.tipo = 'modulo'
  ) then return; end if;

  -- Cursos de solo video de las dos socializaciones (los crea 0005; en una base nueva, aquí).
  select c.id into v_peligros_c from public.cursos c
  where c.empresa_id = v_empresa and c.titulo = 'Socialización de peligros y controles existentes';
  if v_peligros_c is null then
    insert into public.cursos (empresa_id, titulo, subtitulo, video_url, duracion_seg, porcentaje_minimo, activo)
    values (v_empresa, 'Socialización de peligros y controles existentes', null, c_video, 52, 95, true)
    returning id into v_peligros_c;
  end if;
  select c.id into v_politicas from public.cursos c
  where c.empresa_id = v_empresa and c.titulo = 'Socialización de políticas';
  if v_politicas is null then
    insert into public.cursos (empresa_id, titulo, subtitulo, video_url, duracion_seg, porcentaje_minimo, activo)
    values (v_empresa, 'Socialización de políticas', null, c_video, 52, 95, true)
    returning id into v_politicas;
  end if;

  -- El programa anterior (12 actividades) queda inactivo: sus certificados y su avance se conservan.
  update public.programas set activo = false where empresa_id = v_empresa and activo;

  insert into public.programas (empresa_id, nombre, proyecto)
  values (v_empresa, 'Inducción SG-SST', 'Proyecto Cobrasco')
  returning id into v_programa;

  insert into public.secciones (programa_id, nombre, descripcion, orden)
  values (v_programa, 'Formatos', 'Diligencia y firma los formatos de ingreso.', 1)
  returning id into v_formatos;
  insert into public.secciones (programa_id, nombre, descripcion, orden)
  values (v_programa, 'Módulos', 'En cada módulo: el video, la evaluación y los peligros de tu trabajo. La asistencia se registra sola.', 2)
  returning id into v_modulos;

  insert into public.actividades (seccion_id, codigo, titulo, tipo, orden, config)
  values
    (v_formatos, 'TH-FOR-011', 'Autorización de datos personales y uso de imagen', 'formato', 1, jsonb_build_object(
      'archivo_url', '/docs/sst/th-for-011-autorizacion-tratamiento-datos-uso-imagen.docx', 'formato', 'docx',
      'peso', 39400, 'requiere_firma', true, 'modalidad', 'download-sign-email', 'duracion', 3,
      'nombre_archivo', 'TH-FOR-011 Formato Autorización para el tratamiento de datos personales y uso de imagen.docx')),
    (v_formatos, 'SST-FOR-057', 'Reporte de condiciones de salud', 'formato', 2, jsonb_build_object(
      'archivo_url', '/docs/sst/sst-for-057-reporte-condiciones-salud.docx', 'formato', 'docx',
      'peso', 44104, 'requiere_firma', true, 'modalidad', 'download-sign-email', 'duracion', 5,
      'nombre_archivo', 'SST-FOR-057 Reporte de condiciones de salud.docx')),
    (v_formatos, 'SST-FOR-011', 'Matriz de perfil sociodemográfico', 'formato', 3, jsonb_build_object(
      'archivo_url', '/docs/sst/sst-for-011-matriz-perfil-sociodemografico.xlsx', 'formato', 'xlsx',
      'peso', 157144, 'requiere_firma', true, 'modalidad', 'download-sign-email', 'duracion', 3,
      'nombre_archivo', 'SST-FOR-011 Matriz de perfil sociodemográfico.xlsx'));

  insert into public.actividades (seccion_id, titulo, descripcion, tipo, orden, curso_id, config)
  values
    (v_modulos, 'Inducción y reinducción SG-SST',
     'Políticas de seguridad, procedimientos de emergencia y el rol del colaborador en el SG-SST. Incluye la evaluación (SST-FOR-093) y la identificación de los peligros de tu trabajo.',
     'modulo', 1, v_curso, jsonb_build_object('evaluacion', true, 'peligros', true)),
    (v_modulos, 'Socialización de peligros y controles',
     'Los peligros del proyecto y los controles existentes.',
     'modulo', 2, v_peligros_c, jsonb_build_object('evaluacion', false, 'peligros', false)),
    (v_modulos, 'Socialización de políticas',
     'Las políticas del SG-SST de Volador Colombia.',
     'modulo', 3, v_politicas, jsonb_build_object('evaluacion', false, 'peligros', false));
end;
$$;

-- ── Seguridad (igual que 0001–0007) ──────────────────────────────────────────────────────────────────────────
revoke truncate, references, trigger on all tables in schema public from service_role;
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
