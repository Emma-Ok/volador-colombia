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
-- Dos trabajadores: el principal (aprueba y obtiene el certificado; nombre y cargo con tildes y ñ para revisar
-- el PDF) y uno para probar los intentos agotados (reprobar 3 veces reinicia el video).
-- Fechas de expedición FICTICIAS (segundo factor del login, migración 0007; documentadas en docs/02-como-probarlo.md).
insert into public.trabajadores (empresa_id, cedula, nombre, cargo, tipo, fecha_expedicion)
select empresa.id, t.cedula, t.nombre, t.cargo, t.tipo, t.fecha_expedicion::date
from empresa
cross join (
  values
    ('123456789',  'Andrés Felipe Castañeda', 'Auxiliar de Gestión SST', 'Trabajador',  '2010-03-15'),
    ('1020300777', 'Laura Peña Ruiz',         'Auxiliar de obra',        'Contratista', '2015-07-22')
) as t (cedula, nombre, cargo, tipo, fecha_expedicion)
on conflict (empresa_id, cedula) do update
  set nombre = excluded.nombre, cargo = excluded.cargo, tipo = excluded.tipo,
      fecha_expedicion = excluded.fecha_expedicion;

-- ── Evaluación (paso 2): 20 preguntas DE EJEMPLO de inducción SST ─────────────────────────────────────────────
-- Cada intento toma 10 al azar (`cursos.preguntas_por_intento`) y aprueba con 8 (`nota_minima`), máx. 3 intentos.
-- `correcta` = número (1–4) de la opción correcta. El backend baraja preguntas y opciones en cada intento.
-- Se insertan solo si el curso aún no tiene preguntas.
--
-- Para reemplazarlas por las reales del responsable SST (SQL Editor de Supabase o MCP `execute_sql`):
--   1. Desactívalas (el historial de intentos y respuestas se conserva): update public.preguntas set activa = false
--      where curso_id = '<curso>';
--   2. Inserta las reales con el mismo bloque de abajo (sin la condición `not exists`).
with curso as (
  select c.id
  from public.cursos c
  join public.empresas e on e.id = c.empresa_id
  where e.codigo_acceso = 'VOLADOR' and c.titulo = 'Tu trabajo tiene riesgos.'
),
datos (orden, enunciado, correcta, opciones) as (
  values
    (1, '¿Cuál de estas afirmaciones sobre los Elementos de Protección Personal (EPP) es correcta?', 4,
     array['Solo se usan cuando el supervisor está presente.',
           'Se pueden quitar si hace calor o resultan incómodos.',
           'Si un EPP está dañado, se usa igual hasta terminar el turno.',
           'Se revisan antes de usarlos, se usan durante toda la tarea y se reportan si están dañados.']),
    (2, 'Tu casco tiene una fisura después de un golpe. ¿Qué debes hacer?', 2,
     array['Seguir usándolo: la fisura es pequeña.',
           'Dejar de usarlo, reportarlo y pedir uno nuevo antes de continuar.',
           'Pegarlo con cinta y seguir trabajando.',
           'Cambiarlo con el de un compañero sin avisar.']),
    (3, 'Ves un cable eléctrico expuesto en tu frente de trabajo. ¿Qué debes hacer?', 2,
     array['Seguir trabajando con cuidado y comentarlo al final de la semana.',
           'Reportarlo de inmediato por el canal de reportes y avisar a tu supervisor.',
           'Esperar a que otro compañero lo reporte, porque no es tu área.',
           'Repararlo tú mismo aunque no estés capacitado ni autorizado.']),
    (4, '¿Qué es un acto inseguro?', 1,
     array['Una acción de una persona que la expone a ella o a otros a un accidente, como no usar el arnés.',
           'Un piso en mal estado o una máquina sin guarda.',
           'Una enfermedad causada por el trabajo.',
           'Una inspección de seguridad programada.']),
    (5, '¿Qué es una condición insegura?', 3,
     array['Trabajar cansado o con sueño.',
           'Hacer bromas pesadas en el frente de obra.',
           'Una situación del lugar o de los equipos que puede causar un accidente, como una escalera rota.',
           'Usar el celular mientras se camina.']),
    (6, 'Un compañero casi se cae por un piso resbaloso, pero no se lastimó. ¿Qué es lo correcto?', 3,
     array['No reportarlo, porque nadie salió herido.',
           'Reportarlo solo si se dañó algún equipo o herramienta.',
           'Reportarlo como casi-accidente: la próxima vez puede haber una lesión.',
           'Reportarlo únicamente si el supervisor lo vio.']),
    (7, '¿A quién debes reportar un peligro, un incidente o un casi-accidente?', 1,
     array['A tu jefe inmediato y al responsable SST, por el canal de reportes de la empresa.',
           'Solo a tus compañeros de cuadrilla, para que tengan cuidado.',
           'A nadie: los reportes los hace únicamente el área de SST.',
           'A la ARL, cuando termine la obra.']),
    (8, 'Suena la alarma de evacuación. ¿Qué haces primero?', 4,
     array['Terminar la tarea que estabas haciendo.',
           'Volver al campamento por tus objetos personales.',
           'Correr por la ruta más corta aunque no esté señalizada.',
           'Suspender la tarea, seguir la ruta de evacuación señalizada y dirigirte al punto de encuentro.']),
    (9, '¿Para qué sirve el punto de encuentro en una emergencia?', 2,
     array['Para guardar las herramientas mientras pasa la emergencia.',
           'Para reunirse en un lugar seguro y verificar que nadie falte.',
           'Para esperar a que la emergencia termine y volver a trabajar.',
           'Para que los visitantes firmen el registro de ingreso.']),
    (10, 'Se inicia un conato de incendio y no sabes usar el extintor. ¿Qué es lo correcto?', 3,
     array['Intentar apagarlo con agua aunque haya equipos eléctricos.',
           'Grabarlo con el celular para reportarlo después.',
           'Dar la alarma, alejarte y avisar a la brigada de emergencias.',
           'Esconderte en una oficina cercana.']),
    (11, 'Un compañero sufre una herida y sangra. ¿Cuál es la primera acción adecuada?', 1,
     array['Avisar al brigadista o a la persona de primeros auxilios y protegerte antes de ayudarlo.',
           'Darle cualquier medicamento que tengas.',
           'Moverlo rápido a otro lugar aunque tenga golpes fuertes.',
           'Esperar a que termine el turno para atenderlo.']),
    (12, 'Te piden un trabajo en alturas y la línea de vida está en mal estado. ¿Qué haces?', 2,
     array['Lo haces rápido para no retrasar la obra.',
           'Detienes la tarea y la reportas: tienes derecho a no hacer un trabajo inseguro.',
           'Lo haces, porque negarte puede traerte una sanción.',
           'Le pides a un compañero con más experiencia que lo haga por ti.']),
    (13, '¿Cuál es un deber del trabajador en seguridad y salud en el trabajo?', 4,
     array['Decidir por su cuenta qué normas cumplir.',
           'Usar los EPP solo cuando lo vigilan.',
           'Ocultar los accidentes leves para no afectar los indicadores.',
           'Cumplir las normas, procurar el cuidado de su salud y reportar los peligros.']),
    (14, '¿Cuál es un derecho del trabajador en seguridad y salud en el trabajo?', 1,
     array['Recibir capacitación, EPP adecuados y trabajar en condiciones seguras.',
           'Trabajar sin afiliación a la ARL si así lo prefiere.',
           'Negarse a toda capacitación obligatoria.',
           'Pagar de su bolsillo los EPP que necesita.']),
    (15, '¿Qué es el COPASST?', 3,
     array['La aseguradora que paga las incapacidades.',
           'Un formato para solicitar vacaciones.',
           'El Comité Paritario de Seguridad y Salud en el Trabajo, con representantes de la empresa y de los trabajadores.',
           'El área de compras de los elementos de protección.']),
    (16, '¿Cuál es una función del COPASST?', 2,
     array['Contratar y despedir personal.',
           'Vigilar el cumplimiento del SG-SST, proponer mejoras y participar en la investigación de accidentes.',
           'Fijar los salarios de los trabajadores.',
           'Aprobar los permisos personales de los trabajadores.']),
    (17, '¿Para qué sirven las pausas activas?', 4,
     array['Para reemplazar la hora de almuerzo.',
           'Para salir temprano de la jornada.',
           'Solo para el personal de oficina.',
           'Para estirar y relajar el cuerpo durante la jornada y prevenir lesiones por posturas y movimientos repetitivos.']),
    (18, '¿Cuál es la forma correcta de levantar una carga del piso?', 1,
     array['Doblar las rodillas, mantener la espalda recta y la carga cerca del cuerpo.',
           'Doblar la espalda con las piernas rectas.',
           'Girar el tronco mientras se levanta la carga.',
           'Levantarla de un tirón para hacerlo más rápido.']),
    (19, '¿Qué indica una señal de seguridad de color amarillo con negro?', 3,
     array['Una salida de emergencia.',
           'La ubicación de un equipo contra incendios.',
           'Advertencia de un peligro: hay que tener precaución.',
           'Una obligación, como usar casco.']),
    (20, '¿Por qué se debe mantener el orden y el aseo en el frente de trabajo?', 2,
     array['Solo para que se vea bien ante los visitantes.',
           'Porque reduce tropiezos, caídas, golpes e incendios.',
           'Porque así lo exige únicamente el cliente.',
           'No es necesario si el trabajo es temporal.'])
),
preguntas as (
  insert into public.preguntas (curso_id, orden, enunciado)
  select curso.id, d.orden, d.enunciado
  from curso, datos d
  where not exists (select 1 from public.preguntas p where p.curso_id = curso.id)
  returning id, orden
)
insert into public.opciones (pregunta_id, texto, es_correcta)
select p.id, o.texto, o.n = d.correcta
from preguntas p
join datos d using (orden)
cross join lateral unnest(d.opciones) with ordinality as o (texto, n);

-- ── Identificación de peligros (paso 3, Fase 3) ──────────────────────────────────────────────────────────────
-- En dev el curso de prueba la exige: el certificado se emite al guardar la identificación (no al aprobar).
-- El catálogo GTC 45 lo crea la migración 0004 (también existe en producción).
update public.cursos c
set requiere_peligros = true
from public.empresas e
where e.id = c.empresa_id and e.codigo_acceso = 'VOLADOR' and c.titulo = 'Tu trabajo tiene riesgos.';

-- ── Programa de inducción (recorrido /sst, migración 0005) ──────────────────────────────────────────────────
-- 4 formatos, 3 videos con seguimiento, evaluación, identificación de peligros y 3 registros de asistencia (12
-- actividades). La migración 0005 lo crea si la empresa VOLADOR ya existía; en una BD nueva las migraciones corren
-- antes que este seed, así que se repite aquí (mismo bloque; no hace nada si el programa ya existe).
do $$
declare
  v_empresa    uuid;
  v_curso      uuid;
  v_politicas  uuid;
  v_peligros_c uuid;
  v_programa   uuid;
  v_formatos   uuid;
  v_capacit    uuid;
  v_evalua     uuid;
  v_video_ind  uuid;
  v_video_pol  uuid;
  v_peligros   uuid;
  v_evaluacion uuid;
  -- Video público de prueba (tráiler de Sintel, W3C): el mismo del curso principal.
  c_video      constant text := 'https://media.w3.org/2010/05/sintel/trailer.mp4';
begin
  select e.id into v_empresa from public.empresas e where e.codigo_acceso = 'VOLADOR';
  if v_empresa is null then return; end if;
  select c.id into v_curso from public.cursos c where c.empresa_id = v_empresa and c.titulo = 'Tu trabajo tiene riesgos.';
  if v_curso is null then return; end if;
  if exists (select 1 from public.programas p where p.empresa_id = v_empresa and p.nombre = 'Inducción SG-SST') then return; end if;

  -- Cursos de solo video (sin evaluación) para las dos socializaciones con seguimiento.
  insert into public.cursos (empresa_id, titulo, subtitulo, video_url, duracion_seg, porcentaje_minimo, activo)
  values (v_empresa, 'Socialización de peligros y controles existentes', null, c_video, 52, 95, true)
  returning id into v_peligros_c;
  insert into public.cursos (empresa_id, titulo, subtitulo, video_url, duracion_seg, porcentaje_minimo, activo)
  values (v_empresa, 'Socialización de políticas', null, c_video, 52, 95, true)
  returning id into v_politicas;

  insert into public.programas (empresa_id, nombre, proyecto)
  values (v_empresa, 'Inducción SG-SST', 'Proyecto Cobrasco')
  returning id into v_programa;

  insert into public.secciones (programa_id, nombre, descripcion, orden)
  values (v_programa, 'Formatos', 'Descarga cada formato, diligéncialo y fírmalo.', 1)
  returning id into v_formatos;
  insert into public.secciones (programa_id, nombre, descripcion, orden)
  values (v_programa, 'Capacitación', 'Mira cada video completo y reporta los peligros de tu trabajo.', 2)
  returning id into v_capacit;
  insert into public.secciones (programa_id, nombre, descripcion, orden)
  values (v_programa, 'Evaluación', 'Responde la evaluación; los registros de asistencia se marcan solos.', 3)
  returning id into v_evalua;

  -- Formatos (descargar, diligenciar y firmar).
  insert into public.actividades (seccion_id, codigo, titulo, tipo, orden, config)
  values
    (v_formatos, 'TH-FOR-011', 'Formato de autorización', 'formato', 1, jsonb_build_object(
      'archivo_url', '/docs/sst/th-for-011-autorizacion-tratamiento-datos-uso-imagen.docx', 'formato', 'docx',
      'peso', 39400, 'requiere_firma', true, 'modalidad', 'download-sign-email', 'duracion', 3,
      'nombre_archivo', 'TH-FOR-011 Formato Autorización para el tratamiento de datos personales y uso de imagen.docx')),
    (v_formatos, 'SST-FOR-093', 'Formato de evaluación', 'formato', 2, jsonb_build_object(
      'archivo_url', '/docs/sst/sst-for-093-evaluacion-induccion-reinduccion.docx', 'formato', 'docx',
      'peso', 479969, 'requiere_firma', true, 'modalidad', 'download-sign-email', 'duracion', 3,
      'nombre_archivo', 'SST-FOR-093 Formato de evaluación de inducción y reinducción SG-SST.docx')),
    (v_formatos, 'SST-FOR-011', 'Matriz de perfil', 'formato', 3, jsonb_build_object(
      'archivo_url', '/docs/sst/sst-for-011-matriz-perfil-sociodemografico.xlsx', 'formato', 'xlsx',
      'peso', 157144, 'requiere_firma', true, 'modalidad', 'download-sign-email', 'duracion', 3,
      'nombre_archivo', 'SST-FOR-011 Matriz de perfil sociodemográfico.xlsx')),
    (v_formatos, 'SST-FOR-057', 'Reporte de condiciones de salud', 'formato', 4, jsonb_build_object(
      'archivo_url', '/docs/sst/sst-for-057-reporte-condiciones-salud.docx', 'formato', 'docx',
      'peso', 44104, 'requiere_firma', true, 'modalidad', 'download-sign-email', 'duracion', 3,
      'nombre_archivo', 'SST-FOR-057 Reporte de condiciones de salud.docx'));

  -- Capacitación: tres videos con seguimiento y el reporte de actos y condiciones inseguras (peligros).
  insert into public.actividades (seccion_id, titulo, descripcion, tipo, orden, curso_id)
  values (v_capacit, 'Inducción y reinducción SG-SST — Volador Colombia SAS',
          'Políticas de seguridad, procedimientos de emergencia y el rol del colaborador dentro del Sistema de Gestión de Seguridad y Salud en el Trabajo.',
          'video', 1, v_curso)
  returning id into v_video_ind;
  insert into public.actividades (seccion_id, titulo, tipo, orden, curso_id)
  values (v_capacit, 'Socialización de peligros y controles existentes', 'video', 2, v_peligros_c);
  insert into public.actividades (seccion_id, titulo, tipo, orden, curso_id)
  values (v_capacit, 'Socialización de políticas', 'video', 3, v_politicas)
  returning id into v_video_pol;

  -- Evaluación (depende del video de inducción) y, después, la identificación de peligros (depende de aprobarla).
  insert into public.actividades (seccion_id, titulo, tipo, orden, curso_id, depende_de)
  values (v_evalua, 'Evaluación de conocimientos SG-SST', 'evaluacion', 1, v_curso, v_video_ind)
  returning id into v_evaluacion;
  insert into public.actividades (seccion_id, titulo, descripcion, tipo, orden, curso_id, depende_de)
  values (v_capacit, 'Reporte de actos y condiciones inseguras',
          'Identifica los peligros de tu frente de trabajo (actos y condiciones inseguras) y cómo controlarlos.',
          'peligros', 4, v_curso, v_evaluacion)
  returning id into v_peligros;

  -- Registros de asistencia: se marcan solos al completar su actividad de origen.
  insert into public.actividades (seccion_id, titulo, tipo, orden, config)
  values
    (v_evalua, 'Registro de asistencia – Inducción general del SG-SST', 'asistencia', 2,
     jsonb_build_object('actividad_origen_id', v_video_ind)),
    (v_evalua, 'Registro de asistencia – Socialización de políticas', 'asistencia', 3,
     jsonb_build_object('actividad_origen_id', v_video_pol)),
    (v_evalua, 'Registro de asistencia – Socialización de actos y condiciones inseguras', 'asistencia', 4,
     jsonb_build_object('actividad_origen_id', v_peligros));
end;
$$;

-- ── Administrador de prueba ──────────────────────────────────────────────────────────────────────────────────
-- No va aquí (el correo no se versiona): `pnpm admin:crear` lo toma de ADMIN_SEED_EMAIL en backend/.dev.vars.
