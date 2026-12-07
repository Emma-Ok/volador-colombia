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
    ('1020300777', 'Laura Peña Ruiz',         'Auxiliar de obra',        'Trabajador',  '2015-07-22')
) as t (cedula, nombre, cargo, tipo, fecha_expedicion)
on conflict (empresa_id, cedula) do update
  set nombre = excluded.nombre, cargo = excluded.cargo, tipo = excluded.tipo,
      fecha_expedicion = excluded.fecha_expedicion;

-- ── Evaluación (paso 2): 20 preguntas DE EJEMPLO (`es_prueba`) y luego las 12 reales del SST-FOR-093 ─────────
-- Las de ejemplo (opción única; `correcta` = número 1–4 de la opción correcta) se insertan solo si el curso aún no
-- tiene preguntas; el bloque del SST-FOR-093 (el mismo de la migración 0009) las desactiva y carga las reales:
-- 12 en el orden del formato (`cursos.orden_fijo`), aprueba con 10 (`nota_minima`), máx. 3 intentos.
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
  insert into public.preguntas (curso_id, orden, enunciado, es_prueba)
  select curso.id, d.orden, d.enunciado, true
  from curso, datos d
  where not exists (select 1 from public.preguntas p where p.curso_id = curso.id)
  returning id, orden
)
insert into public.opciones (pregunta_id, texto, es_correcta)
select p.id, o.texto, o.n = d.correcta
from preguntas p
join datos d using (orden)
cross join lateral unnest(d.opciones) with ordinality as o (texto, n);

-- Las 12 preguntas reales del SST-FOR-093 (migración 0009).
do $$
declare
  v_empresa uuid;
  v_curso   uuid;
  v_id      uuid;
  q         jsonb;
  -- Las 12 preguntas del formato SST-FOR-093 v4, en su orden. `correcta` = clave (ver docs: claves a confirmar).
  c_preguntas constant jsonb := $json$[
 {"tipo": "abierta", "califica": false, "enunciado": "¿En qué año fue establecida la empresa Volador y cuál es la principal actividad que ha venido desarrollando desde su creación?", "ayuda": "Escriba o diga en qué año nació Volador Colombia y a qué se dedica la empresa.", "opciones": [], "orden": 1},
 {"tipo": "unica", "enunciado": "¿Cuál de los siguientes enunciados corresponde al valor Seguridad primero de la empresa?", "ayuda": "Marque la frase que mejor cuida a las personas.", "opciones": [{"texto": "Cumplir la normatividad de cada zona.", "correcta": false}, {"texto": "Proteger y velar por el bienestar de los colaboradores.", "correcta": true}, {"texto": "Respetar a las comunidades.", "correcta": false}, {"texto": "Actuar con transparencia.", "correcta": false}], "orden": 2},
 {"tipo": "unica", "enunciado": "¿Cuál es la misión principal de la empresa?", "ayuda": "Marque la frase que mejor explica para qué existe la empresa.", "opciones": [{"texto": "Ser reconocida únicamente como la compañía con mayor producción minera en Colombia.", "correcta": false}, {"texto": "Posicionarse en el país como una compañía que fortalece el conocimiento geológico mediante la exploración responsable de recursos minerales.", "correcta": true}, {"texto": "Desarrollar proyectos mineros sin considerar la gestión social y ambiental.", "correcta": false}, {"texto": "Ejecutar únicamente actividades de prospección en zonas rurales.", "correcta": false}], "orden": 3},
 {"tipo": "unica", "enunciado": "¿De qué se compone un Sistema de Gestión de Seguridad y Salud en el Trabajo (SG-SST)?", "ayuda": "Marque la frase que explica correctamente el SG-SST.", "opciones": [{"texto": "Únicamente de capacitaciones y entrega de EPP.", "correcta": false}, {"texto": "De políticas, organización, planificación, aplicación, evaluación, auditoría y mejora continua.", "correcta": true}, {"texto": "Solamente de reportes de accidentes e incapacidades.", "correcta": false}, {"texto": "De normas internacionales que no aplican en Colombia.", "correcta": false}], "orden": 4},
 {"tipo": "unica", "enunciado": "¿Cuáles son las políticas que componen el SG-SST y los lineamientos asociados que maneja la empresa?", "ayuda": "Marque las políticas que usted reconoce en la empresa.", "opciones": [{"texto": "Política del SG-SST", "correcta": false}, {"texto": "Política de Tratamiento de Datos Personales", "correcta": false}, {"texto": "Política de Prevención de Consumo", "correcta": false}, {"texto": "Política de EPP", "correcta": false}, {"texto": "Política de Convivencia Laboral", "correcta": false}, {"texto": "Todas las anteriores", "correcta": true, "fija": true}], "orden": 5},
 {"tipo": "multiple_n", "seleccionar": 3, "enunciado": "Mencione tres peligros a los que puede estar expuesto donde realizará sus labores.", "ayuda": "Seleccione tres (3) según su cargo, sede o frente: Medellín, San Vicente o Proyecto Cobrasco.", "opciones": [{"texto": "Riesgo eléctrico: choque por cables o equipos", "correcta": true}, {"texto": "Mordedura de serpiente: animal ponzoñoso", "correcta": true}, {"texto": "Caída al mismo nivel: resbalón o tropiezo", "correcta": true}, {"texto": "Ruido: helicópteros o equipos", "correcta": true}, {"texto": "Químico: combustibles o sustancias", "correcta": true}, {"texto": "Caída de objetos: golpe por objeto que cae", "correcta": true}, {"texto": "Mecánico: máquinas o herramientas", "correcta": true}, {"texto": "Incendio / explosión: llama o combustible", "correcta": true}, {"texto": "Biomecánico: movimientos repetitivos", "correcta": true}], "orden": 6},
 {"tipo": "multiple_exacta", "califica": false, "enunciado": "Seleccione los elementos de protección personal (EPP) que aplican a su cargo.", "ayuda": "Si su cargo es administrativo y en su puesto habitual no usa EPP específico, marque No aplica. Si ingresa a un área operativa, debe usar el EPP exigido para esa zona o actividad. Recuerde: el EPP se define según el cargo, la actividad, la matriz de peligros y el área a la que ingrese.", "opciones": [{"texto": "Casco de seguridad", "correcta": false}, {"texto": "Gafas o lentes de seguridad", "correcta": false}, {"texto": "Protección auditiva tipo copa", "correcta": false}, {"texto": "Botas de seguridad PVC", "correcta": false}, {"texto": "Hombrera sufridor ambidiestra", "correcta": false}, {"texto": "Delantal en vaqueta", "correcta": false}, {"texto": "Delantal de carnaza", "correcta": false}, {"texto": "Guantes resistentes a químicos", "correcta": false}, {"texto": "Guantes de protección mecánica", "correcta": false}, {"texto": "No aplica", "correcta": false, "fija": true}], "orden": 7},
 {"tipo": "multiple_n", "seleccionar": 2, "enunciado": "Mencione dos condiciones inseguras que podrían presentarse en su cargo.", "ayuda": "Señale dos condiciones inseguras que puedan presentarse en su trabajo.", "opciones": [{"texto": "Herramienta en mal estado", "correcta": true}, {"texto": "Cable suelto o expuesto", "correcta": true}, {"texto": "Piso mojado o lodoso", "correcta": true}, {"texto": "Borde sin protección", "correcta": true}], "orden": 8},
 {"tipo": "unica", "enunciado": "¿En cuánto tiempo máximo debe el empleador reportar un accidente a la ARL?", "ayuda": "Marque la opción correcta.", "opciones": [{"texto": "2 días hábiles.", "correcta": true}, {"texto": "8 días hábiles.", "correcta": false}, {"texto": "15 días hábiles.", "correcta": false}], "orden": 9},
 {"tipo": "unica", "enunciado": "¿Cuál es el tiempo en que el trabajador debe reportar un accidente o incidente de trabajo a su empleador o jefe inmediato?", "ayuda": "Marque la opción correcta.", "opciones": [{"texto": "Después de los 2 días hábiles siguientes.", "correcta": false}, {"texto": "Inmediatamente, tan pronto ocurre el accidente.", "correcta": true}, {"texto": "Solo si requiere incapacidad médica.", "correcta": false}, {"texto": "Al finalizar la jornada laboral.", "correcta": false}], "orden": 10},
 {"tipo": "grupos", "enunciado": "Mencione una obligación del trabajador y una del empleador en Seguridad y Salud en el Trabajo.", "ayuda": "Marque una responsabilidad del trabajador y una de la empresa.", "grupos": [{"id": "trabajador", "titulo": "Obligación del trabajador", "seleccionar": 1}, {"id": "empleador", "titulo": "Obligación del empleador", "seleccionar": 1}], "opciones": [{"texto": "Usar correctamente los EPP requeridos.", "correcta": true, "grupo": "trabajador"}, {"texto": "Cumplir normas, procedimientos e instrucciones de seguridad.", "correcta": true, "grupo": "trabajador"}, {"texto": "Reportar actos y condiciones inseguras, incidentes y accidentes.", "correcta": true, "grupo": "trabajador"}, {"texto": "Participar en capacitaciones y cuidar su seguridad y la de sus compañeros.", "correcta": true, "grupo": "trabajador"}, {"texto": "Realizar inducción, capacitación y reinducción.", "correcta": true, "grupo": "empleador"}, {"texto": "Identificar peligros, evaluar riesgos y aplicar controles.", "correcta": true, "grupo": "empleador"}, {"texto": "Entregar EPP y proporcionar condiciones y recursos seguros.", "correcta": true, "grupo": "empleador"}, {"texto": "Reportar accidentes a la ARL e investigar incidentes y accidentes.", "correcta": true, "grupo": "empleador"}], "orden": 11},
 {"tipo": "multiple_n", "seleccionar": 2, "enunciado": "Seleccione dos actos inseguros que no se deben realizar en el trabajo.", "ayuda": "Marque dos situaciones donde la persona actúa de forma insegura.", "opciones": [{"texto": "Caminar distraído con celular", "correcta": true}, {"texto": "Fumar cerca de combustible", "correcta": true}, {"texto": "Trabajar sin casco", "correcta": true}, {"texto": "Pararse bajo una carga suspendida", "correcta": true}], "orden": 12}
]$json$::jsonb;
begin
  select e.id into v_empresa from public.empresas e where e.codigo_acceso = 'VOLADOR';
  if v_empresa is null then return; end if;
  select c.id into v_curso from public.cursos c where c.empresa_id = v_empresa and c.titulo = 'Tu trabajo tiene riesgos.';
  if v_curso is null then return; end if;
  -- Ya cargadas: el curso tiene preguntas reales.
  if exists (select 1 from public.preguntas p where p.curso_id = v_curso and not p.es_prueba) then return; end if;

  -- Las de ejemplo se desactivan (el historial de intentos y respuestas se conserva).
  update public.preguntas set activa = false, es_prueba = true where curso_id = v_curso;

  for q in select value from jsonb_array_elements(c_preguntas) loop
    insert into public.preguntas (curso_id, orden, enunciado, ayuda, tipo, seleccionar, grupos, califica, es_prueba)
    values (
      v_curso, (q ->> 'orden')::integer, q ->> 'enunciado', q ->> 'ayuda', q ->> 'tipo',
      (q ->> 'seleccionar')::integer, q -> 'grupos', coalesce((q ->> 'califica')::boolean, true), false
    )
    returning id into v_id;
    insert into public.opciones (pregunta_id, texto, es_correcta, grupo, orden, fija)
    select v_id, o ->> 'texto', coalesce((o ->> 'correcta')::boolean, false), o ->> 'grupo', n::integer,
           coalesce((o ->> 'fija')::boolean, false)
    from jsonb_array_elements(q -> 'opciones') with ordinality as t(o, n);
  end loop;

  -- SST-FOR-093: 12 preguntas en el orden del formato; aprueba con 10 correctas (8,3/10). Las preguntas 1 y 7
  -- no se califican solas (quedan para revisión del responsable SST). Intentos: los que ya tenía el curso.
  update public.cursos set preguntas_por_intento = 12, nota_minima = 10, orden_fijo = true where id = v_curso;
end;
$$;

-- ── Identificación de peligros (paso 3, Fase 3) ──────────────────────────────────────────────────────────────
-- En dev el curso de prueba la exige: el certificado se emite al guardar la identificación (no al aprobar).
-- El catálogo GTC 45 lo crea la migración 0004 (también existe en producción).
update public.cursos c
set requiere_peligros = true
from public.empresas e
where e.id = c.empresa_id and e.codigo_acceso = 'VOLADOR' and c.titulo = 'Tu trabajo tiene riesgos.';

-- ── Programa de inducción (recorrido /sst, migraciones 0005 y 0008) ─────────────────────────────────────────
-- 3 formatos y 3 módulos (video + evaluación + peligros + asistencia automática). La migración 0008 lo crea
-- si la empresa VOLADOR ya existía; en una BD nueva las migraciones corren antes que este seed, así que se repite aquí
-- (mismo bloque; deja inactivo un programa anterior y no hace nada si el activo ya tiene módulos).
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
  update public.programas set activo = false where empresa_id = v_empresa and activo and audiencia = 'trabajador';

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

-- ── Formatos digitales TH-FOR-011 y SST-FOR-057 (migración 0010; mismo bloque) ─────────────────────────────────
-- Se diligencian y firman en la app; las actividades del programa activo quedan enlazadas (`formato_id`).
do $$
declare
  v_empresa uuid;
  v_th011   uuid;
  v_sst057  uuid;
begin
  select e.id into v_empresa from public.empresas e where e.codigo_acceso = 'VOLADOR';
  if v_empresa is null then return; end if;
  if exists (select 1 from public.formatos f where f.empresa_id = v_empresa) then return; end if;

  insert into public.formatos (empresa_id, codigo, titulo, proceso, version, fecha_version, esquema)
  values (v_empresa, 'TH-FOR-011', 'Autorización para el tratamiento de datos personales y uso de imagen',
          'PROCESO DE TALENTO HUMANO', '2', '17-05-2026', $th011${"secciones": [{"id": "autorizacion", "titulo": "Autorización", "descripcion": "Lee el texto completo de la autorización.", "campos": [{"id": "texto_autorizacion", "etiqueta": "Autorización para el tratamiento de datos personales y uso de imagen", "tipo": "texto_legal", "obligatorio": false, "texto": "En cumplimiento de la Ley 1581 de 2012, el Decreto 1074 de 2015 y demás normas concordantes sobre protección de datos personales, VOLADOR COLOMBIA S.A.S. informa al titular de los datos personales lo siguiente:\n## 1. AUTORIZACIÓN DEL TITULAR\nAutorizo de manera previa, expresa, libre, voluntaria, informada e inequívoca a VOLADOR COLOMBIA S.A.S. para que realice directamente o a través de terceros encargados el tratamiento de mis datos personales, incluyendo la recolección, almacenamiento, uso, circulación, transmisión, transferencia, actualización, conservación y supresión de la información suministrada.\nLa presente autorización aplica para el ingreso, permanencia, ejecución de actividades, control operacional, cumplimiento contractual, gestión administrativa y actividades relacionadas con Seguridad y Salud en el Trabajo en los proyectos y operaciones desarrollados por VOLADOR COLOMBIA S.A.S.\nLa Política de Tratamiento y Protección de Datos Personales de VOLADOR COLOMBIA S.A.S. está disponible en https://voladorcolombia.co/ y puede ser consultada en las oficinas de la Compañía.\n## 2. FINALIDADES DEL TRATAMIENTO\nLos datos personales serán utilizados para las siguientes finalidades:\n- Desarrollar procesos de selección, evaluación, contratación, vinculación laboral, comercial o contractual.\n- Validar requisitos de ingreso a proyectos, campamentos, instalaciones y áreas operativas.\n- Gestionar afiliaciones y verificaciones al Sistema de Seguridad Social Integral.\n- Ejecutar procesos administrativos, laborales, contractuales y contables.\n- Gestionar pagos, nómina, facturación, certificaciones y obligaciones contractuales.\n- Administrar información requerida para el Sistema de Gestión de Seguridad y Salud en el Trabajo (SG-SST).\n- Gestionar exámenes médicos ocupacionales, vigilancia epidemiológica, restricciones médicas y reportes ante la ARL.\n- Gestionar procesos de capacitación, inducción, entrenamiento y reinducción.\n- Controlar el acceso y permanencia en instalaciones, proyectos, campamentos y áreas operativas.\n- Gestionar permisos de ingreso, control de visitantes y validación documental.\n- Atender emergencias médicas, evacuaciones, rescates y demás situaciones de emergencia.\n- Contactar familiares o personas autorizadas en caso de emergencia.\n- Implementar controles de seguridad física, tecnológica y electrónica.\n- Gestionar investigaciones de incidentes, accidentes, actos y condiciones inseguras.\n- Dar cumplimiento a obligaciones legales, contractuales y regulatorias aplicables.\n- Gestionar archivo físico y digital de documentación.\n- Realizar comunicaciones institucionales, administrativas, operacionales y de SST.\n- Garantizar la trazabilidad documental y operativa dentro de los proyectos desarrollados por la organización.\n- Implementar sistemas de videovigilancia y monitoreo mediante cámaras de seguridad para control de acceso, seguridad física, prevención de incidentes, protección de bienes, control operacional y atención de emergencias dentro de las instalaciones, campamentos y proyectos de la organización.\n## 3. TRATAMIENTO DE DATOS SENSIBLES\nDe conformidad con el artículo 5 de la Ley 1581 de 2012, VOLADOR COLOMBIA S.A.S. podrá realizar tratamiento de datos sensibles relacionados con:\n- Condiciones de salud.\n- Exámenes médicos ocupacionales.\n- Restricciones médicas y conceptos ocupacionales.\n- Tipo de sangre.\n- Información requerida por la ARL.\n- Información sociodemográfica requerida para programas de promoción y prevención.\n- Registro fotográfico y audiovisual para identificación, control de acceso, evidencias operacionales y actividades de SST.\n- Información de beneficiarios menores de edad para afiliaciones al Sistema de Seguridad Social.\nUsted no está obligado a suministrar datos sensibles. Sin embargo, cuando la entrega de cierta información sea un requisito legal o de Seguridad y Salud en el Trabajo (SG-SST), su no suministro podrá limitar el ingreso a las instalaciones o la ejecución de actividades, por razones ajenas a la voluntad de la Compañía.\n## 4. AUTORIZACIÓN DE USO DE IMAGEN Y MATERIAL AUDIOVISUAL\nAutorizo a VOLADOR COLOMBIA S.A.S. para captar, almacenar, reproducir, utilizar, conservar y circular mi imagen personal mediante fotografías, grabaciones de video, sistemas de videovigilancia (CCTV) y/o cualquier otro material audiovisual obtenido durante el desarrollo de actividades, proyectos, visitas, capacitaciones, inspecciones, operaciones, reuniones, campañas, socializaciones y demás actividades relacionadas con la empresa.\nLa presente autorización comprende las siguientes finalidades:\n- Evidencias documentales y registros del SG-SST.\n- Informes internos y externos.\n- Capacitaciones y campañas de prevención.\n- Presentaciones corporativas e institucionales.\n- Gestión documental y archivo histórico.\n- Publicaciones institucionales, informativas, operacionales y corporativas.\n- Material educativo y socialización de proyectos.\n- Publicaciones en medios físicos, digitales, página web y redes corporativas de la organización.\n- Implementar controles de seguridad física, control operacional, control de acceso, prevención de incidentes, investigaciones internas, protección de bienes y atención de emergencias mediante sistemas de videovigilancia (CCTV) instalados en campamentos, oficinas, accesos, áreas operativas y demás instalaciones de la organización.\nVOLADOR COLOMBIA S.A.S. se compromete a no utilizar las imágenes en contextos que afecten la dignidad, intimidad, honra o buen nombre del titular.\nLa presente autorización no genera contraprestación económica alguna y podrá aplicarse en Colombia o en el exterior únicamente para las finalidades autorizadas.\n## 5. DERECHOS DEL TITULAR\nComo titular de los datos personales tengo derecho a:\n- Conocer, actualizar y rectificar mis datos personales.\n- Solicitar prueba de la autorización otorgada.\n- Ser informado sobre el uso dado a mis datos.\n- Presentar consultas y reclamos relacionados con el tratamiento de la información.\n- Solicitar la supresión de mis datos cuando sea procedente.\n- Revocar la autorización otorgada cuando no exista deber legal o contractual que lo impida.\n- Acceder gratuitamente a mis datos personales tratados por la empresa.\n## 6. CANALES DE ATENCIÓN\nPara consultas, solicitudes o reclamos relacionados con protección de datos personales, el titular podrá comunicarse a través de:\n- Correo electrónico: infovolador1@gmail.com\n- Dirección: Calle 3 Sur No. 43A-52 Oficina 1103 – Medellín"}]}, {"id": "titular", "titulo": "Datos del titular", "campos": [{"id": "nombre", "etiqueta": "Nombres y apellidos", "tipo": "texto", "obligatorio": true, "prellenarDesde": "nombre"}, {"id": "documento", "etiqueta": "Número de documento", "tipo": "texto", "obligatorio": true, "prellenarDesde": "cedula"}, {"id": "en_calidad_de", "etiqueta": "En calidad de", "tipo": "seleccion", "obligatorio": true, "prellenarDesde": "modalidad_vinculacion", "opciones": [{"valor": "directo", "etiqueta": "Empleado directo"}, {"valor": "en_mision", "etiqueta": "Empleado en misión"}, {"valor": "contratista", "etiqueta": "Contratista"}, {"valor": "subcontratista", "etiqueta": "Subcontratista"}, {"valor": "visitante", "etiqueta": "Visitante"}, {"valor": "proveedor", "etiqueta": "Proveedor"}, {"valor": "otro", "etiqueta": "Otro", "pideCual": true}]}, {"id": "ciudad", "etiqueta": "Se firma en la ciudad de", "tipo": "texto", "obligatorio": true}, {"id": "fecha", "etiqueta": "Fecha", "tipo": "fecha", "obligatorio": true, "prellenarDesde": "fecha_hoy"}]}, {"id": "declaracion", "titulo": "7. Declaración del titular", "campos": [{"id": "acepto", "etiqueta": "Declaración", "tipo": "casillas", "obligatorio": true, "opciones": [{"valor": "acepto", "etiqueta": "Declaro que he sido informado(a) de manera clara, suficiente y previa acerca de las finalidades y condiciones del tratamiento de mis datos personales y uso de imagen, y que otorgo esta autorización de manera libre, voluntaria e informada."}]}]}], "firma": {"etiqueta": "8. Firma del titular"}}$th011$::jsonb)
  returning id into v_th011;
  insert into public.formatos (empresa_id, codigo, titulo, proceso, version, fecha_version, esquema)
  values (v_empresa, 'SST-FOR-057', 'Reporte de condiciones de salud',
          'SISTEMA DE GESTIÓN EN SEGURIDAD Y SALUD EN EL TRABAJO', '4', '22-10-2025', $sst057${"secciones": [{"id": "consentimiento", "titulo": "Tratamiento de datos de salud", "campos": [{"id": "texto_consentimiento", "etiqueta": "Información sobre el tratamiento de sus datos", "tipo": "texto_legal", "obligatorio": false, "texto": "VOLADOR COLOMBIA S.A.S., preocupada por el bienestar y el cumplimiento normativo, informa que los datos consignados en este formato, incluyendo la información de salud (considerada DATO SENSIBLE), serán tratados conforme a nuestra Política de Tratamiento y Protección de Datos Personales.\nFINALIDAD: La información será utilizada ÚNICA Y EXCLUSIVAMENTE para fines de prevención de riesgos laborales, planificación de Programas de Vigilancia Epidemiológica (PVE) y cumplimiento del Sistema de Gestión de Seguridad y Salud en el Trabajo.\nCONSENTIMIENTO: Manifiesto que fui informado de mi derecho a NO contestar las preguntas de carácter sensible y que la información suministrada se utiliza para mi propia protección y bienestar en las áreas de trabajo."}]}, {"id": "datos_generales", "titulo": "Datos generales", "campos": [{"id": "nombre", "etiqueta": "Nombres y apellidos completos", "tipo": "texto", "obligatorio": true, "prellenarDesde": "nombre"}, {"id": "fecha", "etiqueta": "Fecha", "tipo": "fecha", "obligatorio": true, "prellenarDesde": "fecha_hoy"}, {"id": "cedula", "etiqueta": "Cédula", "tipo": "texto", "obligatorio": true, "prellenarDesde": "cedula"}, {"id": "genero", "etiqueta": "Género", "tipo": "seleccion", "obligatorio": true, "opciones": [{"valor": "m", "etiqueta": "M"}, {"valor": "f", "etiqueta": "F"}, {"valor": "otro", "etiqueta": "Otro"}]}, {"id": "edad", "etiqueta": "Edad actual", "tipo": "numero", "obligatorio": true, "min": 14, "max": 100}, {"id": "municipio", "etiqueta": "Municipio de residencia", "tipo": "texto", "obligatorio": true}, {"id": "rh", "etiqueta": "Tipo de sangre (RH)", "tipo": "texto", "obligatorio": true, "sensible": true}, {"id": "eps", "etiqueta": "EPS", "tipo": "texto", "obligatorio": true}, {"id": "arl", "etiqueta": "ARL", "tipo": "texto", "obligatorio": true}, {"id": "poliza", "etiqueta": "Nombre de póliza y/o seguro (si tiene)", "tipo": "texto", "obligatorio": false}, {"id": "telefono", "etiqueta": "Teléfono de contacto (personal)", "tipo": "texto", "obligatorio": true}, {"id": "emergencia", "etiqueta": "Nombre y teléfono en caso de emergencia", "tipo": "texto", "obligatorio": true}, {"id": "modalidad", "etiqueta": "Modalidad de vinculación", "tipo": "seleccion", "obligatorio": true, "prellenarDesde": "modalidad_vinculacion", "opciones": [{"valor": "directo", "etiqueta": "Directo"}, {"valor": "en_mision", "etiqueta": "En misión"}, {"valor": "contratista", "etiqueta": "Contratista"}, {"valor": "visitante", "etiqueta": "Visitante"}]}]}, {"id": "antecedentes", "titulo": "Antecedentes y condición médica", "descripcion": "Marque la opción que aplica. Si responde SÍ, explique (diagnóstico, fecha y/o tratamiento).", "campos": [{"id": "cardiovascular", "etiqueta": "¿Ha sido diagnosticado o se encuentra en tratamiento por Hipertensión Arterial, Hiperlipidemia, Arritmias, Enfermedades Coronarias u otra patología?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Cuál (indique el diagnóstico, fecha y/o tratamiento)"}, {"id": "diabetes", "etiqueta": "¿Ha sido diagnosticado con Diabetes Mellitus (Azúcar alta)?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Explique (diagnóstico, fecha y/o tratamiento)"}, {"id": "columna", "etiqueta": "¿Presenta Hernia discal, Lumbalgia crónica o ha sido operado de columna vertebral?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Cuál (indique el diagnóstico, fecha y/o tratamiento)"}, {"id": "articulaciones", "etiqueta": "¿Presenta lesiones o limitaciones de movimiento en Hombros, Rodillas o Muñecas (Ej. Túnel Carpiano)?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Cuál (indique el diagnóstico, fecha y/o tratamiento)"}, {"id": "respiratorio", "etiqueta": "¿Ha sido diagnosticado con Asma, Bronquitis Crónica, Silicosis o EPOC?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Cuál (indique el diagnóstico, fecha y/o tratamiento)"}, {"id": "neurologico", "etiqueta": "¿Sufre de Vértigo, Mareos frecuentes o Convulsiones/Epilepsia?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Cuál (indique el diagnóstico, fecha y/o tratamiento)"}, {"id": "alergias", "etiqueta": "¿Es alérgico (a) algún medicamento, alimento, sustancia o picadura de insectos?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "¿Cuál (es)? Describa la alergia"}, {"id": "medicamentos", "etiqueta": "¿Consume actualmente algún medicamento?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "¿Cuál (es)? Indique cuál(es) y el motivo de su consumo"}, {"id": "tropicales", "etiqueta": "¿Ha sido diagnosticado con Malaria, Dengue o Fiebre Amarilla en los últimos 2 años?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Cuál (indique el diagnóstico, fecha y/o tratamiento)"}, {"id": "cirugias", "etiqueta": "¿Ha sido sometido a alguna intervención quirúrgica o hospitalización por cualquier causa en los últimos 12 meses?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Cuál (indique el diagnóstico, fecha y/o tratamiento)"}, {"id": "vacunacion", "etiqueta": "¿Cuenta con el esquema de vacunación completo para la zona de Quibdó (Ej. Fiebre Amarilla, Tétanos, Hepatitis B)?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Cuál"}]}, {"id": "habitos", "titulo": "Hábitos", "campos": [{"id": "fuma", "etiqueta": "¿Fuma actualmente?", "tipo": "si_no", "obligatorio": true, "sensible": true}, {"id": "alcohol", "etiqueta": "¿Consume bebidas alcohólicas con una frecuencia mayor a una vez por semana?", "tipo": "si_no", "obligatorio": true, "sensible": true}, {"id": "psicoactivas", "etiqueta": "¿Consume sustancias psicoactivas?", "tipo": "si_no", "obligatorio": true, "sensible": true}, {"id": "actividad_fisica", "etiqueta": "¿Realiza algún tipo de actividad física (ej. deporte, caminata) al menos 3 veces a la semana?", "tipo": "si_no", "obligatorio": true, "sensible": true}, {"id": "sueno", "etiqueta": "¿Duerme al menos 7 horas diarias en promedio?", "tipo": "si_no", "obligatorio": true, "sensible": true}, {"id": "curso_alturas", "etiqueta": "¿Cuenta con Curso de Alturas Vigente requerido para su labor?", "tipo": "seleccion", "obligatorio": true, "opciones": [{"valor": "si", "etiqueta": "Sí"}, {"valor": "no", "etiqueta": "No"}, {"valor": "no_aplica", "etiqueta": "No aplica"}]}]}, {"id": "musculo_esqueleticos", "titulo": "Síntomas músculo-esqueléticos", "descripcion": "¿Presenta actualmente dolor, lesión, enfermedad o alguna limitación en las siguientes partes del cuerpo?", "campos": [{"id": "cuello", "etiqueta": "Cuello", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"}, {"id": "hombro_derecho", "etiqueta": "Hombro derecho", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"}, {"id": "hombro_izquierdo", "etiqueta": "Hombro izquierdo", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"}, {"id": "espalda_baja", "etiqueta": "Espalda baja / Cintura", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"}, {"id": "brazo_derecho", "etiqueta": "Brazo derecho", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"}, {"id": "brazo_izquierdo", "etiqueta": "Brazo izquierdo", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"}, {"id": "rodilla_izquierda", "etiqueta": "Rodilla izquierda", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"}, {"id": "rodilla_derecha", "etiqueta": "Rodilla derecha", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"}, {"id": "tobillo_derecho", "etiqueta": "Tobillo derecho", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"}, {"id": "tobillo_izquierdo", "etiqueta": "Tobillo izquierdo", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"}]}, {"id": "declaracion", "titulo": "Declaración", "campos": [{"id": "declaro", "etiqueta": "Declaración", "tipo": "casillas", "obligatorio": true, "opciones": [{"valor": "acepto", "etiqueta": "Declaro que la información suministrada en este formato es veraz y completa. Entiendo que la falsedad en la información puede afectar la planificación y la efectividad de las medidas de protección y prevención de riesgos laborales que VOLADOR COLOMBIA S.A.S. implementa para mi seguridad y salud en el trabajo."}]}]}], "firma": {"etiqueta": "Firma"}}$sst057$::jsonb)
  returning id into v_sst057;

  -- Las actividades del programa activo pasan a diligenciarse y firmarse en la app (la descarga en blanco sigue).
  update public.actividades a set formato_id = case a.codigo when 'TH-FOR-011' then v_th011 else v_sst057 end
  from public.secciones s, public.programas p
  where s.id = a.seccion_id and p.id = s.programa_id and p.empresa_id = v_empresa and p.activo
    and a.tipo = 'formato' and a.codigo in ('TH-FOR-011', 'SST-FOR-057');
end;
$$;

-- ── Encuesta sociodemográfica SST-FOR-011 (migración 0011; mismo bloque) ──────────────────────────────────────
do $$
declare
  v_empresa uuid;
  v_sst011  uuid;
begin
  select e.id into v_empresa from public.empresas e where e.codigo_acceso = 'VOLADOR';
  if v_empresa is null then return; end if;
  if exists (select 1 from public.formatos f where f.empresa_id = v_empresa and f.codigo = 'SST-FOR-011') then return; end if;

  insert into public.formatos (empresa_id, codigo, titulo, proceso, version, fecha_version, esquema)
  values (v_empresa, 'SST-FOR-011', 'Encuesta de perfil sociodemográfico',
          'SISTEMA DE GESTIÓN DE SEGURIDAD Y SALUD EN EL TRABAJO (SG-SST)', '4', '29-09-2025', $sst011${"secciones":[{"id":"datos_personales","titulo":"Datos personales","campos":[{"id":"aviso","etiqueta":"Nota de protección de datos","tipo":"texto_legal","obligatorio":false,"texto":"Nota de protección de datos: Los datos aquí consignados serán tratados conforme a la Política de Protección de Datos Personales de VOLADOR COLOMBIA S.A.S. y se utilizarán únicamente para fines relacionados con el SG-SST."},{"id":"tipo_documento","etiqueta":"Tipo de identificación","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"Tarjeta identidad","etiqueta":"Tarjeta identidad"},{"valor":"Cedula ciudadanía","etiqueta":"Cedula ciudadanía"},{"valor":"Cedula extranjería ","etiqueta":"Cedula extranjería"},{"valor":"Pasaporte","etiqueta":"Pasaporte"},{"valor":"Permiso especial de permanencia ","etiqueta":"Permiso especial de permanencia"}],"columna":"D","prellenarDesde":"tipo_documento"},{"id":"documento","etiqueta":"Número de identificación","tipo":"texto","obligatorio":true,"columna":"E","prellenarDesde":"cedula"},{"id":"nombres","etiqueta":"Nombres completos","tipo":"texto","obligatorio":true,"columna":"F","prellenarDesde":"nombres","ayuda":"Tus nombres y apellidos deben coincidir con los de tu registro."},{"id":"apellidos","etiqueta":"Apellidos completos","tipo":"texto","obligatorio":true,"columna":"G","prellenarDesde":"apellidos"},{"id":"correo","etiqueta":"Correo electrónico","tipo":"texto","obligatorio":false,"columna":"H"},{"id":"celular","etiqueta":"Número celular","tipo":"texto","obligatorio":true,"columna":"AE"},{"id":"fecha_nacimiento","etiqueta":"Fecha de nacimiento","tipo":"fecha","obligatorio":true,"columna":"M"},{"id":"edad","etiqueta":"Edad actual","tipo":"calculado","obligatorio":false,"calculo":{"tipo":"edad","desde":"fecha_nacimiento"},"columna":"N","unidad":"años"},{"id":"nacionalidad","etiqueta":"Nacionalidad","tipo":"texto","obligatorio":true,"columna":"O"},{"id":"genero","etiqueta":"Género","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"Masculino","etiqueta":"Masculino"},{"valor":"Femenino","etiqueta":"Femenino"},{"valor":"Transgénero","etiqueta":"Transgénero"},{"valor":"No binario (combinación de ambos)","etiqueta":"No binario (combinación de ambos)"},{"valor":"Agénero (No me identifico)","etiqueta":"Agénero (No me identifico)"}],"columna":"J"},{"id":"orientacion_sexual","etiqueta":"Orientación sexual","tipo":"seleccion","obligatorio":false,"opciones":[{"valor":"Gay","etiqueta":"Gay"},{"valor":"Lesbiana","etiqueta":"Lesbiana"},{"valor":"Bisexual","etiqueta":"Bisexual"},{"valor":"Heterosexual","etiqueta":"Heterosexual"},{"valor":"Asexual","etiqueta":"Asexual"},{"valor":"No aplica","etiqueta":"No aplica"}],"columna":"K","sensible":true},{"id":"estado_civil","etiqueta":"Estado civil","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"Soltero","etiqueta":"Soltero"},{"valor":"Unión libre","etiqueta":"Unión libre"},{"valor":"Casado","etiqueta":"Casado"},{"valor":"Separado","etiqueta":"Separado"},{"valor":"Divorciado","etiqueta":"Divorciado"},{"valor":"Viudo","etiqueta":"Viudo"}],"columna":"X"}]},{"id":"vivienda","titulo":"Vivienda y servicios","campos":[{"id":"ciudad_vivienda","etiqueta":"Ciudad de la vivienda","tipo":"texto","obligatorio":true,"columna":"Z"},{"id":"barrio","etiqueta":"Ubicación de la vivienda (barrio)","tipo":"texto","obligatorio":true,"columna":"Y"},{"id":"direccion","etiqueta":"Dirección de la vivienda","tipo":"texto","obligatorio":true,"columna":"AA"},{"id":"estrato","etiqueta":"Estrato socioeconómico de la vivienda","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"1","etiqueta":"1"},{"valor":"2","etiqueta":"2"},{"valor":"3","etiqueta":"3"},{"valor":"4","etiqueta":"4"},{"valor":"5","etiqueta":"5"},{"valor":"6","etiqueta":"6"}],"columna":"AB"},{"id":"tipo_vivienda","etiqueta":"Tipo de vivienda","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"Casa","etiqueta":"Casa"},{"valor":"Apartamento","etiqueta":"Apartamento"}],"columna":"AC"},{"id":"caracteristicas_vivienda","etiqueta":"Características de la vivienda","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"Propia","etiqueta":"Propia"},{"valor":"Arrendada","etiqueta":"Arrendada"},{"valor":"Familiar ","etiqueta":"Familiar"},{"valor":"Compartida con otras familias","etiqueta":"Compartida con otras familias"}],"columna":"AD"},{"id":"energia","etiqueta":"¿Tiene energía eléctrica?","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"Sí","etiqueta":"Sí"},{"valor":"No","etiqueta":"No"}],"columna":"AF"},{"id":"alcantarillado","etiqueta":"¿Tiene servicio de alcantarillado?","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"Sí","etiqueta":"Sí"},{"valor":"No","etiqueta":"No"}],"columna":"AG"},{"id":"acueducto","etiqueta":"¿Tiene servicio de acueducto?","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"Sí","etiqueta":"Sí"},{"valor":"No","etiqueta":"No"}],"columna":"AH"},{"id":"gas","etiqueta":"¿Tiene servicio de gas natural o red pública?","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"Sí","etiqueta":"Sí"},{"valor":"No","etiqueta":"No"}],"columna":"AI"},{"id":"residuos","etiqueta":"¿Tiene servicio de recolección de residuos?","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"Sí","etiqueta":"Sí"},{"valor":"No","etiqueta":"No"}],"columna":"AJ"},{"id":"computador","etiqueta":"¿En su hogar tienen computador?","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"Sí","etiqueta":"Sí"},{"valor":"No","etiqueta":"No"}],"columna":"AK"},{"id":"internet","etiqueta":"¿En su hogar tienen internet?","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"Sí","etiqueta":"Sí"},{"valor":"No","etiqueta":"No"}],"columna":"AL"}]},{"id":"familia","titulo":"Familia","campos":[{"id":"personas_vive","etiqueta":"Número de personas con quien vive (sin incluirse)","tipo":"numero","obligatorio":true,"min":0,"max":30,"columna":"AM"},{"id":"cabeza_familia","etiqueta":"Cabeza de familia","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"Sí","etiqueta":"Sí"},{"valor":"No","etiqueta":"No"}],"columna":"AN"},{"id":"composicion_familia","etiqueta":"Cómo se compone su familia (integrantes)","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"Soltero(a) sin hijos","etiqueta":"Soltero(a) sin hijos"},{"valor":"Soltero(a) con hijos","etiqueta":"Soltero(a) con hijos"},{"valor":"Casado(a) sin hijos","etiqueta":"Casado(a) sin hijos"},{"valor":"Casado(a) con hijos","etiqueta":"Casado(a) con hijos"},{"valor":"Unión libre sin hijos","etiqueta":"Unión libre sin hijos"},{"valor":"Unión libre con hijos","etiqueta":"Unión libre con hijos"},{"valor":"Madre/padre cabeza de hogar","etiqueta":"Madre/padre cabeza de hogar"},{"valor":"Vive con padres/familiares","etiqueta":"Vive con padres/familiares"},{"valor":"Otro (especificar)","etiqueta":"Otro (especificar)","pideCual":true}],"columna":"AO","etiquetaCual":"Especifique"},{"id":"personas_a_cargo","etiqueta":"Número de personas a cargo","tipo":"numero","obligatorio":true,"min":0,"max":30,"columna":"AP"},{"id":"numero_hijos","etiqueta":"Número de hijos","tipo":"numero","obligatorio":true,"min":0,"max":30,"columna":"AQ"},{"id":"hijos_fechas","etiqueta":"Fecha de nacimiento de cada hijo (hasta 5)","tipo":"fechas","obligatorio":false,"max":5,"columna":"AR"},{"id":"personas_discapacidad","etiqueta":"Número de personas en situación de discapacidad","tipo":"numero","obligatorio":false,"min":0,"max":30,"columna":"AW","sensible":true},{"id":"contacto_emergencia","etiqueta":"En caso de emergencia, ¿a quién podemos contactar? (nombre y teléfono)","tipo":"texto","obligatorio":true,"columna":"AX","equivalente":{"formato":"SST-FOR-057","campo":"emergencia"}}]},{"id":"educacion","titulo":"Educación y población","campos":[{"id":"escolaridad","etiqueta":"Escolaridad","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"Analfabeta","etiqueta":"Analfabeta"},{"valor":"Básica Primaria","etiqueta":"Básica Primaria"},{"valor":"Secundaria/Bachiller","etiqueta":"Secundaria/Bachiller"},{"valor":"Técnico","etiqueta":"Técnico"},{"valor":"Tecnólogo","etiqueta":"Tecnólogo"},{"valor":"Profesional","etiqueta":"Profesional"},{"valor":"Especialización","etiqueta":"Especialización"},{"valor":"Maestría","etiqueta":"Maestría"},{"valor":"Doctorado","etiqueta":"Doctorado"}],"columna":"AY"},{"id":"pertenencia_etnica","etiqueta":"Pertenencia étnica","tipo":"seleccion","obligatorio":false,"opciones":[{"valor":"Indígena","etiqueta":"Indígena"},{"valor":"Rom","etiqueta":"Rom"},{"valor":"Raizal","etiqueta":"Raizal"},{"valor":"Palenquero","etiqueta":"Palenquero"},{"valor":"Afrocolombiano","etiqueta":"Afrocolombiano"},{"valor":"Mulato","etiqueta":"Mulato"},{"valor":"No aplica","etiqueta":"No aplica"}],"columna":"AZ","sensible":true},{"id":"poblaciones_especiales","etiqueta":"Poblaciones de especial protección","tipo":"seleccion","obligatorio":false,"opciones":[{"valor":"Adulto Mayor","etiqueta":"Adulto Mayor"},{"valor":"Desplazado","etiqueta":"Desplazado"},{"valor":"Persona con Discapacidad","etiqueta":"Persona con Discapacidad"},{"valor":"Madre Cabeza de Familia","etiqueta":"Madre Cabeza de Familia"},{"valor":"Campesino/a","etiqueta":"Campesino/a"},{"valor":"Mujer víctima de Violencia de Género","etiqueta":"Mujer víctima de Violencia de Género"},{"valor":"No aplica","etiqueta":"No aplica"}],"columna":"BA","sensible":true}]},{"id":"salud","titulo":"Salud y afiliaciones","campos":[{"id":"rh","etiqueta":"RH","tipo":"seleccion","obligatorio":false,"opciones":[{"valor":"A+","etiqueta":"A+"},{"valor":"A-","etiqueta":"A-"},{"valor":"B+","etiqueta":"B+"},{"valor":"B-","etiqueta":"B-"},{"valor":"AB+","etiqueta":"AB+"},{"valor":"AB-","etiqueta":"AB-"},{"valor":"O+","etiqueta":"O+"},{"valor":"O-","etiqueta":"O-"}],"columna":"L","sensible":true,"equivalente":{"formato":"SST-FOR-057","campo":"rh"}},{"id":"peso","etiqueta":"Peso (kg)","tipo":"numero","obligatorio":false,"min":30,"max":250,"columna":"P","sensible":true,"decimales":1},{"id":"talla","etiqueta":"Talla (m)","tipo":"numero","obligatorio":false,"min":1,"max":2.5,"columna":"Q","sensible":true,"decimales":2,"ayuda":"En metros, por ejemplo 1,70."},{"id":"imc","etiqueta":"IMC (fórmula)","tipo":"calculado","obligatorio":false,"calculo":{"tipo":"imc","peso":"peso","talla":"talla"},"columna":"R","unidad":"kg/m²"},{"id":"imc_redondeado","etiqueta":"IMC redondeado","tipo":"calculado","obligatorio":false,"calculo":{"tipo":"imc_redondeado","peso":"peso","talla":"talla"},"columna":"S","unidad":"kg/m²"},{"id":"clasificacion_oms","etiqueta":"Clasificación OMS","tipo":"calculado","obligatorio":false,"calculo":{"tipo":"clasificacion_oms","peso":"peso","talla":"talla"},"columna":"T"},{"id":"eps","etiqueta":"EPS a la cual está afiliado","tipo":"texto","obligatorio":true,"columna":"BB","equivalente":{"formato":"SST-FOR-057","campo":"eps"}},{"id":"seguro_medico","etiqueta":"¿Tiene algún seguro médico o medicina prepagada?","tipo":"si_no_cual","obligatorio":true,"etiquetaCual":"¿Cuál?","columna":"BC"},{"id":"fondo_pensiones","etiqueta":"Administradora de fondo de pensiones","tipo":"texto","obligatorio":true,"columna":"BD"}]},{"id":"trabajo","titulo":"Trabajo","campos":[{"id":"relacion_laboral","etiqueta":"Relación laboral","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"En Misión (A Tiempo)","etiqueta":"En Misión (A Tiempo)"},{"valor":"Contratista Volador ","etiqueta":"Contratista Volador"},{"valor":"Soratama (empleado directo de Soratama)","etiqueta":"Soratama (empleado directo de Soratama)"},{"valor":"Soratama – contratista para Volador ","etiqueta":"Soratama – contratista para Volador"},{"valor":"Volador (empleado directo de Volador)","etiqueta":"Volador (empleado directo de Volador)"}],"columna":"C","prellenarDesde":"relacion_laboral","equivalente":{"formato":"SST-FOR-057","campo":"modalidad","mapa":{"directo":"Volador (empleado directo de Volador)","en_mision":"En Misión (A Tiempo)","contratista":"Contratista Volador "}}},{"id":"forma_vinculacion","etiqueta":"Forma de vinculación","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"A termino fijo","etiqueta":"A termino fijo"},{"valor":"Indefinido","etiqueta":"Indefinido"},{"valor":"Por obra o labor","etiqueta":"Por obra o labor"},{"valor":"Contrato de prestación de servicios","etiqueta":"Contrato de prestación de servicios"},{"valor":"Honorarios/servicios profesionales","etiqueta":"Honorarios/servicios profesionales"}],"columna":"BF","prellenarDesde":"forma_vinculacion"},{"id":"fecha_ingreso","etiqueta":"Fecha de inicio del contrato","tipo":"fecha","obligatorio":true,"columna":"B","prellenarDesde":"fecha_ingreso"},{"id":"antiguedad_empresa","etiqueta":"Antigüedad en la empresa","tipo":"calculado","obligatorio":false,"calculo":{"tipo":"antiguedad","desde":"fecha_ingreso"},"columna":"BI","unidad":"años"},{"id":"sede","etiqueta":"Sede de trabajo","tipo":"texto","obligatorio":true,"columna":"I","prellenarDesde":"sede"},{"id":"area","etiqueta":"Nombre del área de trabajo","tipo":"texto","obligatorio":true,"columna":"BG","prellenarDesde":"area"},{"id":"cargo","etiqueta":"Nombre del cargo","tipo":"texto","obligatorio":true,"columna":"BH","prellenarDesde":"cargo"},{"id":"fecha_inicio_cargo","etiqueta":"¿Desde qué fecha desempeña este cargo? (incluye su experiencia previa en el cargo)","tipo":"fecha","obligatorio":true},{"id":"antiguedad_cargo","etiqueta":"Antigüedad en el cargo (experiencia)","tipo":"calculado","obligatorio":false,"calculo":{"tipo":"antiguedad","desde":"fecha_inicio_cargo"},"columna":"BJ","unidad":"años"},{"id":"transporte","etiqueta":"Medio de transporte para ir a laborar","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"A pie","etiqueta":"A pie"},{"valor":"Bicicleta","etiqueta":"Bicicleta"},{"valor":"Moto","etiqueta":"Moto"},{"valor":"Carro particular","etiqueta":"Carro particular"},{"valor":"Carro compartido (carpooling)","etiqueta":"Carro compartido (carpooling)"},{"valor":"Transporte público (bus, colectivo)","etiqueta":"Transporte público (bus, colectivo)"},{"valor":"Metro / Tranvía / Cable","etiqueta":"Metro / Tranvía / Cable"},{"valor":"Taxi","etiqueta":"Taxi"},{"valor":"Aplicaciones (Uber, Didi, InDriver, etc.)","etiqueta":"Aplicaciones (Uber, Didi, InDriver, etc.)"},{"valor":"Otro (especificar)","etiqueta":"Otro (especificar)","pideCual":true}],"columna":"BE","etiquetaCual":"Especifique"},{"id":"ingresos","etiqueta":"Promedio de ingresos (S.M.L.)","tipo":"seleccion","obligatorio":false,"opciones":[{"valor":"Mínimo Legal (S.M.L.)","etiqueta":"Mínimo Legal (S.M.L.)"},{"valor":"Entre 1 a 3 S.M.L.","etiqueta":"Entre 1 a 3 S.M.L."},{"valor":"Entre 4 a 5 S.M.L.","etiqueta":"Entre 4 a 5 S.M.L."},{"valor":"Entre 5 y 6 S.M.L.","etiqueta":"Entre 5 y 6 S.M.L."},{"valor":"Mas de 7 S.M.L.","etiqueta":"Mas de 7 S.M.L."}],"columna":"BK","sensible":true},{"id":"ingresos_alcanzan","etiqueta":"¿Los ingresos familiares le alcanzan a cubrir los gastos?","tipo":"seleccion","obligatorio":false,"opciones":[{"valor":"Sí","etiqueta":"Sí"},{"valor":"No","etiqueta":"No"}],"columna":"BL","sensible":true},{"id":"talla_camisa","etiqueta":"Talla de camisa","tipo":"texto","obligatorio":true,"columna":"U"},{"id":"talla_pantalon","etiqueta":"Talla de pantalón","tipo":"texto","obligatorio":true,"columna":"V"},{"id":"talla_calzado","etiqueta":"Talla de calzado","tipo":"texto","obligatorio":true,"columna":"W"},{"id":"licencia_conduccion","etiqueta":"¿Cuenta con licencia de conducción vigente?","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"Sí – A1","etiqueta":"Sí – A1"},{"valor":"Sí – A2","etiqueta":"Sí – A2"},{"valor":"Sí – B1","etiqueta":"Sí – B1"},{"valor":"Sí – B2","etiqueta":"Sí – B2"},{"valor":"Sí – C1","etiqueta":"Sí – C1"},{"valor":"Sí – C2","etiqueta":"Sí – C2"},{"valor":"Sí – C3","etiqueta":"Sí – C3"},{"valor":"Sí – C4","etiqueta":"Sí – C4"},{"valor":"Sí – C5","etiqueta":"Sí – C5"},{"valor":"No","etiqueta":"No"}],"columna":"BS"}]},{"id":"habitos","titulo":"Hábitos y tiempo libre","campos":[{"id":"alcohol","etiqueta":"¿Con qué frecuencia consume bebidas alcohólicas?","tipo":"seleccion","obligatorio":false,"opciones":[{"valor":"Nunca","etiqueta":"Nunca"},{"valor":"Ocasional","etiqueta":"Ocasional"},{"valor":"Diario","etiqueta":"Diario"},{"valor":"Semanal","etiqueta":"Semanal"},{"valor":"Quincenal","etiqueta":"Quincenal"},{"valor":"Mensual","etiqueta":"Mensual"}],"columna":"BM","sensible":true},{"id":"fumador","etiqueta":"¿Es fumador?","tipo":"seleccion","obligatorio":false,"opciones":[{"valor":"Sí","etiqueta":"Sí"},{"valor":"No","etiqueta":"No"}],"columna":"BN","sensible":true,"equivalente":{"formato":"SST-FOR-057","campo":"fuma"}},{"id":"exfumador","etiqueta":"¿Es exfumador?","tipo":"seleccion","obligatorio":false,"opciones":[{"valor":"Sí","etiqueta":"Sí"},{"valor":"No","etiqueta":"No"}],"columna":"BO","sensible":true},{"id":"deporte","etiqueta":"¿Practica algún deporte?","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"Sí","etiqueta":"Sí"},{"valor":"No","etiqueta":"No"}],"columna":"BP","equivalente":{"formato":"SST-FOR-057","campo":"actividad_fisica"}},{"id":"que_deporte","etiqueta":"¿Qué deporte practica?","tipo":"texto","obligatorio":false,"columna":"BQ"},{"id":"tiempo_libre","etiqueta":"¿A qué se dedica en su tiempo libre?","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"Otro trabajo","etiqueta":"Otro trabajo"},{"valor":"Labores domésticas","etiqueta":"Labores domésticas"},{"valor":"Recreación y deporte","etiqueta":"Recreación y deporte"},{"valor":"Estudio","etiqueta":"Estudio"},{"valor":"Ninguno","etiqueta":"Ninguno"}],"columna":"BR"}]}]}$sst011$::jsonb)
  returning id into v_sst011;

  -- El SST-FOR-057 toma (y deja corregir) lo que el trabajador ya respondió en la encuesta: RH, EPS, contacto de
  -- emergencia, alcohol, fumar y deporte. Solo cambia el prellenado: las respuestas enviadas no se tocan.
  update public.formatos set esquema = $sst057${"secciones":[{"id":"consentimiento","titulo":"Tratamiento de datos de salud","campos":[{"id":"texto_consentimiento","etiqueta":"Información sobre el tratamiento de sus datos","tipo":"texto_legal","obligatorio":false,"texto":"VOLADOR COLOMBIA S.A.S., preocupada por el bienestar y el cumplimiento normativo, informa que los datos consignados en este formato, incluyendo la información de salud (considerada DATO SENSIBLE), serán tratados conforme a nuestra Política de Tratamiento y Protección de Datos Personales.\nFINALIDAD: La información será utilizada ÚNICA Y EXCLUSIVAMENTE para fines de prevención de riesgos laborales, planificación de Programas de Vigilancia Epidemiológica (PVE) y cumplimiento del Sistema de Gestión de Seguridad y Salud en el Trabajo.\nCONSENTIMIENTO: Manifiesto que fui informado de mi derecho a NO contestar las preguntas de carácter sensible y que la información suministrada se utiliza para mi propia protección y bienestar en las áreas de trabajo."}]},{"id":"datos_generales","titulo":"Datos generales","campos":[{"id":"nombre","etiqueta":"Nombres y apellidos completos","tipo":"texto","obligatorio":true,"prellenarDesde":"nombre"},{"id":"fecha","etiqueta":"Fecha","tipo":"fecha","obligatorio":true,"prellenarDesde":"fecha_hoy"},{"id":"cedula","etiqueta":"Cédula","tipo":"texto","obligatorio":true,"prellenarDesde":"cedula"},{"id":"genero","etiqueta":"Género","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"m","etiqueta":"M"},{"valor":"f","etiqueta":"F"},{"valor":"otro","etiqueta":"Otro"}]},{"id":"edad","etiqueta":"Edad actual","tipo":"numero","obligatorio":true,"min":14,"max":100},{"id":"municipio","etiqueta":"Municipio de residencia","tipo":"texto","obligatorio":true},{"id":"rh","etiqueta":"Tipo de sangre (RH)","tipo":"texto","obligatorio":true,"sensible":true,"equivalente":{"formato":"SST-FOR-011","campo":"rh"}},{"id":"eps","etiqueta":"EPS","tipo":"texto","obligatorio":true,"equivalente":{"formato":"SST-FOR-011","campo":"eps"}},{"id":"arl","etiqueta":"ARL","tipo":"texto","obligatorio":true},{"id":"poliza","etiqueta":"Nombre de póliza y/o seguro (si tiene)","tipo":"texto","obligatorio":false},{"id":"telefono","etiqueta":"Teléfono de contacto (personal)","tipo":"texto","obligatorio":true},{"id":"emergencia","etiqueta":"Nombre y teléfono en caso de emergencia","tipo":"texto","obligatorio":true,"equivalente":{"formato":"SST-FOR-011","campo":"contacto_emergencia"}},{"id":"modalidad","etiqueta":"Modalidad de vinculación","tipo":"seleccion","obligatorio":true,"prellenarDesde":"modalidad_vinculacion","opciones":[{"valor":"directo","etiqueta":"Directo"},{"valor":"en_mision","etiqueta":"En misión"},{"valor":"contratista","etiqueta":"Contratista"},{"valor":"visitante","etiqueta":"Visitante"}]}]},{"id":"antecedentes","titulo":"Antecedentes y condición médica","descripcion":"Marque la opción que aplica. Si responde SÍ, explique (diagnóstico, fecha y/o tratamiento).","campos":[{"id":"cardiovascular","etiqueta":"¿Ha sido diagnosticado o se encuentra en tratamiento por Hipertensión Arterial, Hiperlipidemia, Arritmias, Enfermedades Coronarias u otra patología?","tipo":"si_no_cual","obligatorio":true,"sensible":true,"etiquetaCual":"Cuál (indique el diagnóstico, fecha y/o tratamiento)"},{"id":"diabetes","etiqueta":"¿Ha sido diagnosticado con Diabetes Mellitus (Azúcar alta)?","tipo":"si_no_cual","obligatorio":true,"sensible":true,"etiquetaCual":"Explique (diagnóstico, fecha y/o tratamiento)"},{"id":"columna","etiqueta":"¿Presenta Hernia discal, Lumbalgia crónica o ha sido operado de columna vertebral?","tipo":"si_no_cual","obligatorio":true,"sensible":true,"etiquetaCual":"Cuál (indique el diagnóstico, fecha y/o tratamiento)"},{"id":"articulaciones","etiqueta":"¿Presenta lesiones o limitaciones de movimiento en Hombros, Rodillas o Muñecas (Ej. Túnel Carpiano)?","tipo":"si_no_cual","obligatorio":true,"sensible":true,"etiquetaCual":"Cuál (indique el diagnóstico, fecha y/o tratamiento)"},{"id":"respiratorio","etiqueta":"¿Ha sido diagnosticado con Asma, Bronquitis Crónica, Silicosis o EPOC?","tipo":"si_no_cual","obligatorio":true,"sensible":true,"etiquetaCual":"Cuál (indique el diagnóstico, fecha y/o tratamiento)"},{"id":"neurologico","etiqueta":"¿Sufre de Vértigo, Mareos frecuentes o Convulsiones/Epilepsia?","tipo":"si_no_cual","obligatorio":true,"sensible":true,"etiquetaCual":"Cuál (indique el diagnóstico, fecha y/o tratamiento)"},{"id":"alergias","etiqueta":"¿Es alérgico (a) algún medicamento, alimento, sustancia o picadura de insectos?","tipo":"si_no_cual","obligatorio":true,"sensible":true,"etiquetaCual":"¿Cuál (es)? Describa la alergia"},{"id":"medicamentos","etiqueta":"¿Consume actualmente algún medicamento?","tipo":"si_no_cual","obligatorio":true,"sensible":true,"etiquetaCual":"¿Cuál (es)? Indique cuál(es) y el motivo de su consumo"},{"id":"tropicales","etiqueta":"¿Ha sido diagnosticado con Malaria, Dengue o Fiebre Amarilla en los últimos 2 años?","tipo":"si_no_cual","obligatorio":true,"sensible":true,"etiquetaCual":"Cuál (indique el diagnóstico, fecha y/o tratamiento)"},{"id":"cirugias","etiqueta":"¿Ha sido sometido a alguna intervención quirúrgica o hospitalización por cualquier causa en los últimos 12 meses?","tipo":"si_no_cual","obligatorio":true,"sensible":true,"etiquetaCual":"Cuál (indique el diagnóstico, fecha y/o tratamiento)"},{"id":"vacunacion","etiqueta":"¿Cuenta con el esquema de vacunación completo para la zona de Quibdó (Ej. Fiebre Amarilla, Tétanos, Hepatitis B)?","tipo":"si_no_cual","obligatorio":true,"sensible":true,"etiquetaCual":"Cuál"}]},{"id":"habitos","titulo":"Hábitos","campos":[{"id":"fuma","etiqueta":"¿Fuma actualmente?","tipo":"si_no","obligatorio":true,"sensible":true,"equivalente":{"formato":"SST-FOR-011","campo":"fumador"}},{"id":"alcohol","etiqueta":"¿Consume bebidas alcohólicas con una frecuencia mayor a una vez por semana?","tipo":"si_no","obligatorio":true,"sensible":true,"equivalente":{"formato":"SST-FOR-011","campo":"alcohol","mapa":{"Nunca":"no","Ocasional":"no","Mensual":"no","Quincenal":"no","Diario":"si"}}},{"id":"psicoactivas","etiqueta":"¿Consume sustancias psicoactivas?","tipo":"si_no","obligatorio":true,"sensible":true},{"id":"actividad_fisica","etiqueta":"¿Realiza algún tipo de actividad física (ej. deporte, caminata) al menos 3 veces a la semana?","tipo":"si_no","obligatorio":true,"sensible":true,"equivalente":{"formato":"SST-FOR-011","campo":"deporte"}},{"id":"sueno","etiqueta":"¿Duerme al menos 7 horas diarias en promedio?","tipo":"si_no","obligatorio":true,"sensible":true},{"id":"curso_alturas","etiqueta":"¿Cuenta con Curso de Alturas Vigente requerido para su labor?","tipo":"seleccion","obligatorio":true,"opciones":[{"valor":"si","etiqueta":"Sí"},{"valor":"no","etiqueta":"No"},{"valor":"no_aplica","etiqueta":"No aplica"}]}]},{"id":"musculo_esqueleticos","titulo":"Síntomas músculo-esqueléticos","descripcion":"¿Presenta actualmente dolor, lesión, enfermedad o alguna limitación en las siguientes partes del cuerpo?","campos":[{"id":"cuello","etiqueta":"Cuello","tipo":"si_no_cual","obligatorio":true,"sensible":true,"etiquetaCual":"Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"},{"id":"hombro_derecho","etiqueta":"Hombro derecho","tipo":"si_no_cual","obligatorio":true,"sensible":true,"etiquetaCual":"Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"},{"id":"hombro_izquierdo","etiqueta":"Hombro izquierdo","tipo":"si_no_cual","obligatorio":true,"sensible":true,"etiquetaCual":"Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"},{"id":"espalda_baja","etiqueta":"Espalda baja / Cintura","tipo":"si_no_cual","obligatorio":true,"sensible":true,"etiquetaCual":"Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"},{"id":"brazo_derecho","etiqueta":"Brazo derecho","tipo":"si_no_cual","obligatorio":true,"sensible":true,"etiquetaCual":"Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"},{"id":"brazo_izquierdo","etiqueta":"Brazo izquierdo","tipo":"si_no_cual","obligatorio":true,"sensible":true,"etiquetaCual":"Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"},{"id":"rodilla_izquierda","etiqueta":"Rodilla izquierda","tipo":"si_no_cual","obligatorio":true,"sensible":true,"etiquetaCual":"Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"},{"id":"rodilla_derecha","etiqueta":"Rodilla derecha","tipo":"si_no_cual","obligatorio":true,"sensible":true,"etiquetaCual":"Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"},{"id":"tobillo_derecho","etiqueta":"Tobillo derecho","tipo":"si_no_cual","obligatorio":true,"sensible":true,"etiquetaCual":"Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"},{"id":"tobillo_izquierdo","etiqueta":"Tobillo izquierdo","tipo":"si_no_cual","obligatorio":true,"sensible":true,"etiquetaCual":"Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"}]},{"id":"declaracion","titulo":"Declaración","campos":[{"id":"declaro","etiqueta":"Declaración","tipo":"casillas","obligatorio":true,"opciones":[{"valor":"acepto","etiqueta":"Declaro que la información suministrada en este formato es veraz y completa. Entiendo que la falsedad en la información puede afectar la planificación y la efectividad de las medidas de protección y prevención de riesgos laborales que VOLADOR COLOMBIA S.A.S. implementa para mi seguridad y salud en el trabajo."}]}]}],"firma":{"etiqueta":"Firma"}}$sst057$::jsonb
  where empresa_id = v_empresa and codigo = 'SST-FOR-057';

  -- La actividad "Matriz de perfil" pasa a ser la encuesta digital (sin firma; la descarga en blanco sigue).
  update public.actividades a
  set formato_id = v_sst011,
      titulo = 'Encuesta de perfil sociodemográfico',
      config = a.config || jsonb_build_object('requiere_firma', false, 'duracion', 10)
  from public.secciones s, public.programas p
  where s.id = a.seccion_id and p.id = s.programa_id and p.empresa_id = v_empresa and p.activo
    and a.tipo = 'formato' and a.codigo = 'SST-FOR-011';
end;
$$;

-- Perfil laboral de ejemplo: el primer trabajador lo tiene (la encuesta lo bloquea); el segundo lo diligencia.
update public.trabajadores t
set tipo_documento = 'Cedula ciudadanía', area = 'Gestión SST', sede = 'Quibdó', fecha_ingreso = '2024-06-10',
    relacion_laboral = 'Volador (empleado directo de Volador)', forma_vinculacion = 'Indefinido'
from public.empresas e
where e.id = t.empresa_id and e.codigo_acceso = 'VOLADOR' and t.cedula = '123456789' and t.tipo_documento is null;

-- ── Contratistas (0012) ─────────────────────────────────────────────────────────────────────────────────────
-- Programa propio ("Ingreso de contratistas"; sus actividades las agrega 0013), una empresa contratista y dos
-- contratistas de prueba con fechas de expedición FICTICIAS: Julián (recorrido completo) y Marcela (con novedades).
do $$
declare
  v_empresa uuid;
begin
  select e.id into v_empresa from public.empresas e where e.codigo_acceso = 'VOLADOR';
  if v_empresa is null then return; end if;
  if not exists (select 1 from public.programas p where p.empresa_id = v_empresa and p.audiencia = 'contratista') then
    insert into public.programas (empresa_id, nombre, proyecto, audiencia)
    values (v_empresa, 'Ingreso de contratistas', 'Proyecto Cobrasco', 'contratista');
  end if;
  insert into public.empresas_contratistas (empresa_id, nombre, nit)
  values (v_empresa, 'Perforaciones del Pacífico SAS', '901.555.222-3')
  on conflict (empresa_id, nit) do nothing;
end;
$$;

insert into public.trabajadores (empresa_id, cedula, nombre, cargo, tipo, fecha_expedicion, empresa_contratista_id)
select e.id, t.cedula, t.nombre, t.cargo, 'Contratista', t.fecha_expedicion::date, ec.id
from public.empresas e
join public.empresas_contratistas ec on ec.empresa_id = e.id and ec.nit = '901.555.222-3'
cross join (
  values
    ('7012345678', 'Julián Ríos Mena',       'Perforador',       '2011-04-18'),
    ('7098765432', 'Marcela Torres Lozano',  'Ayudante de sondeo', '2013-09-02')
) as t (cedula, nombre, cargo, fecha_expedicion)
where e.codigo_acceso = 'VOLADOR'
on conflict (empresa_id, cedula) do update
  set nombre = excluded.nombre, cargo = excluded.cargo, tipo = excluded.tipo,
      fecha_expedicion = excluded.fecha_expedicion, empresa_contratista_id = excluded.empresa_contratista_id;

-- ── Administrador de prueba ──────────────────────────────────────────────────────────────────────────────────
-- No va aquí (el correo no se versiona): `pnpm admin:crear` lo toma de ADMIN_SEED_EMAIL en backend/.dev.vars.
