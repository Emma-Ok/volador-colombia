-- Datos de prueba (solo entorno dev). Idempotente: se puede ejecutar varias veces.
-- No es una migración: no debe llegar a producción.

-- Carga inicial: el trigger de 0023 (solo se editan borradores) no aplica a los datos de ejemplo, que crean preguntas
-- en versiones publicadas. Solo para esta sesión.
set volador.carga_inicial = 'on';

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
),
-- Versión 1 publicada de su evaluación (0016): 10 preguntas al azar, aprueba con 8, máx. 3 intentos.
version as (
  insert into public.evaluacion_versiones (curso_id, version, estado, preguntas_por_intento, nota_minima, max_intentos,
                                           publicado_at)
  select curso.id, 1, 'publicado', 10, 8, 3, now()
  from curso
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
-- Versión publicada de la evaluación del curso (creada en el bloque anterior): cada pregunta pertenece a una versión.
version as (
  select v.id
  from public.evaluacion_versiones v
  join curso on curso.id = v.curso_id
  where v.estado = 'publicado'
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
  insert into public.preguntas (curso_id, version_id, orden, enunciado, es_prueba)
  select curso.id, version.id, d.orden, d.enunciado, true
  from curso, version, datos d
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
  v_version uuid;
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
  -- Van a la versión publicada de la evaluación (0016).
  select v.id into v_version from public.evaluacion_versiones v where v.curso_id = v_curso and v.estado = 'publicado';
  if v_version is null then return; end if;

  -- Las de ejemplo se desactivan (el historial de intentos y respuestas se conserva).
  update public.preguntas set activa = false, es_prueba = true where curso_id = v_curso;

  for q in select value from jsonb_array_elements(c_preguntas) loop
    insert into public.preguntas (curso_id, version_id, orden, enunciado, ayuda, tipo, seleccionar, grupos, califica,
                                  es_prueba)
    values (
      v_curso, v_version, (q ->> 'orden')::integer, q ->> 'enunciado', q ->> 'ayuda', q ->> 'tipo',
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
  update public.evaluacion_versiones set preguntas_por_intento = 12, nota_minima = 10, orden_fijo = true
  where id = v_version;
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

  -- El programa anterior (12 actividades) queda archivado: sus certificados y su avance se conservan.
  update public.programas set estado = 'archivado', archivado_at = now()
  where empresa_id = v_empresa and estado = 'publicado' and audiencia = 'trabajador';

  insert into public.programas (empresa_id, nombre, proyecto, estado, version, publicado_at)
  values (
    v_empresa, 'Inducción SG-SST', 'Proyecto Cobrasco', 'publicado',
    coalesce((select max(p.version) from public.programas p where p.empresa_id = v_empresa and p.audiencia = 'trabajador'), 0) + 1,
    now()
  )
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
    insert into public.programas (empresa_id, nombre, proyecto, audiencia, estado, version, publicado_at)
    values (v_empresa, 'Ingreso de contratistas', 'Proyecto Cobrasco', 'contratista', 'publicado', 1, now());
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

-- Programa de contratistas (mismo bloque que la migración 0015, idempotente): módulo de inducción para
-- visitantes, formatos y documentos.
do $$
declare
  c_video    constant text := 'https://media.w3.org/2010/05/sintel/trailer.mp4';
  v_empresa  uuid;
  v_programa uuid;
  v_curso    uuid;
  v_version  uuid;
  v_sst065   uuid;
  v_sst106   uuid;
  v_th011    uuid;
  v_sst057   uuid;
  v_s1       uuid;
  v_s2       uuid;
  v_s3       uuid;
  v_id       uuid;
  q          jsonb;
begin
  select e.id into v_empresa from public.empresas e where e.codigo_acceso = 'VOLADOR';
  if v_empresa is null then return; end if;
  select p.id into v_programa from public.programas p
  where p.empresa_id = v_empresa and p.audiencia = 'contratista' and p.activo;
  if v_programa is null then
    insert into public.programas (empresa_id, nombre, proyecto, audiencia, estado, version, publicado_at)
    values (
      v_empresa, 'Ingreso de contratistas', 'Proyecto Cobrasco', 'contratista', 'publicado',
      coalesce((select max(p.version) from public.programas p where p.empresa_id = v_empresa and p.audiencia = 'contratista'), 0) + 1,
      now()
    )
    returning id into v_programa;
  end if;

  -- Curso: video (Cloudflare Stream si VIDEO_PROVIDER=stream; si no, el reproductor actual con este video de
  -- muestra) y la evaluación de 7 preguntas con puntaje por pregunta (100 puntos; aprueba con 80).
  select c.id into v_curso from public.cursos c
  where c.empresa_id = v_empresa and c.titulo = 'Inducción de seguridad para visitantes';
  if v_curso is null then
    insert into public.cursos (empresa_id, titulo, subtitulo, video_url, duracion_seg, porcentaje_minimo, activo,
                               requiere_peligros)
    values (v_empresa, 'Inducción de seguridad para visitantes', 'Proyecto Cobrasco', c_video, 52, 95, true, false)
    returning id into v_curso;
  end if;
  -- Su evaluación, versión 1 publicada (0016): las 7 en orden, aprueba con 80 de 100 puntos, 3 intentos.
  insert into public.evaluacion_versiones (curso_id, version, estado, preguntas_por_intento, nota_minima, max_intentos,
                                           orden_fijo, publicado_at)
  select v_curso, 1, 'publicado', 7, 80, 3, true, now()
  where not exists (select 1 from public.evaluacion_versiones v where v.curso_id = v_curso);
  select v.id into v_version from public.evaluacion_versiones v where v.curso_id = v_curso and v.estado = 'publicado';

  for q in select * from jsonb_array_elements($preg$[{"orden": 1, "puntos": 15, "enunciado": "Antes de ingresar al Proyecto Cobrasco, usted debe informar:", "opciones": [{"texto": "Únicamente su nombre", "correcta": false}, {"texto": "Sus condiciones de salud, alergias, contacto de emergencia y EPS, ARL o póliza de asistencia médica", "correcta": true}, {"texto": "Solamente la empresa que visita.", "correcta": false}]}, {"orden": 2, "puntos": 14, "enunciado": "En caso de sufrir una mordedura, picadura o presentar un malestar durante la visita, usted debe:", "opciones": [{"texto": "Esperar a que finalice el recorrido", "correcta": false}, {"texto": "Automedicarse", "correcta": false}, {"texto": "Informar inmediatamente al personal que lo acompaña para activar la atención de emergencia.", "correcta": true}]}, {"orden": 3, "puntos": 14, "enunciado": "¿Qué debe hacer si el Sistema de Alerta de Tormentas informa una alerta por actividad eléctrica?", "opciones": [{"texto": "Continuar el recorrido hasta terminar la actividad", "correcta": false}, {"texto": "Buscar refugio por cuenta propia", "correcta": false}, {"texto": "Suspender la actividad y seguir las instrucciones del personal de Volador Colombia.", "correcta": true}]}, {"orden": 4, "puntos": 15, "enunciado": "Durante el recorrido por el proyecto usted debe:", "opciones": [{"texto": "Caminar libremente por cualquier área", "correcta": false}, {"texto": "Operar equipos si recibe autorización verbal", "correcta": false}, {"texto": "Permanecer acompañado por el responsable de la visita y respetar las áreas autorizadas.", "correcta": true}]}, {"orden": 5, "puntos": 14, "enunciado": "¿Cuál de los siguientes elementos de protección personal es obligatorio durante el recorrido, según el área visitada?", "opciones": [{"texto": "Gorra", "correcta": false}, {"texto": "Zapatos deportivos", "correcta": false}, {"texto": "Los elementos de protección personal definidos por Volador Colombia para la actividad (casco, botas, gafas, chaleco, entre otros).", "correcta": true}]}, {"orden": 6, "puntos": 14, "enunciado": "Si durante el recorrido observa una serpiente u otro animal silvestre, usted debe:", "opciones": [{"texto": "Intentar retirarlo del área", "correcta": false}, {"texto": "Tomarle una fotografía y acercarse", "correcta": false}, {"texto": "Mantener la distancia e informar inmediatamente al personal que lo acompaña.", "correcta": true}]}, {"orden": 7, "puntos": 14, "enunciado": "Si observa una condición insegura durante el recorrido, usted debe:", "opciones": [{"texto": "Ignorarla", "correcta": false}, {"texto": "Corregirla por su cuenta", "correcta": false}, {"texto": "Reportarla inmediatamente al personal de Volador Colombia que lo acompaña.", "correcta": true}]}]$preg$::jsonb) loop
    continue when exists (select 1 from public.preguntas p where p.curso_id = v_curso and p.orden = (q ->> 'orden')::integer);
    insert into public.preguntas (curso_id, version_id, orden, enunciado, tipo, califica, puntos, es_prueba)
    values (v_curso, v_version, (q ->> 'orden')::integer, q ->> 'enunciado', 'unica', true, (q ->> 'puntos')::smallint, false)
    returning id into v_id;
    insert into public.opciones (pregunta_id, texto, es_correcta, orden)
    select v_id, o ->> 'texto', (o ->> 'correcta')::boolean, n::integer
    from jsonb_array_elements(q -> 'opciones') with ordinality as t(o, n);
  end loop;

  -- Formatos propios de visitantes (los de TH-FOR-011 y SST-FOR-057 se reutilizan).
  insert into public.formatos (empresa_id, codigo, titulo, proceso, version, fecha_version, esquema)
  values (v_empresa, 'SST-FOR-065', 'Autorización de visitantes a proyectos',
          'SISTEMA DE GESTIÓN EN SEGURIDAD Y SALUD EN EL TRABAJO', '5', '16/06/2026', $sst065${"secciones": [{"id": "identificacion", "titulo": "Identificación del visitante", "campos": [{"id": "nombre", "etiqueta": "Nombre completo", "tipo": "texto", "obligatorio": true, "prellenarDesde": "nombre"}, {"id": "tipo_documento", "etiqueta": "Tipo de documento", "tipo": "seleccion", "obligatorio": true, "opciones": [{"valor": "cc", "etiqueta": "CC"}, {"valor": "ce", "etiqueta": "CE"}, {"valor": "pasaporte", "etiqueta": "Pasaporte"}, {"valor": "pep", "etiqueta": "PEP"}]}, {"id": "documento", "etiqueta": "No. de documento", "tipo": "texto", "obligatorio": true, "prellenarDesde": "cedula"}, {"id": "lugar_expedicion", "etiqueta": "Lugar de expedición", "tipo": "texto", "obligatorio": true}, {"id": "empresa", "etiqueta": "Empresa / Entidad", "tipo": "texto", "obligatorio": true, "prellenarDesde": "empresa_contratista"}, {"id": "cargo", "etiqueta": "Cargo / Rol", "tipo": "texto", "obligatorio": true, "prellenarDesde": "cargo"}, {"id": "correo", "etiqueta": "Correo electrónico", "tipo": "texto", "obligatorio": true}, {"id": "telefono", "etiqueta": "Teléfono de contacto", "tipo": "texto", "obligatorio": true}]}, {"id": "visita", "titulo": "Datos de la visita", "campos": [{"id": "proyecto", "etiqueta": "Proyecto / Área", "tipo": "texto_legal", "obligatorio": false, "texto": "EXPLORACIÓN MINERA — VOLADOR COLOMBIA S.A.S."}, {"id": "fecha_ingreso", "etiqueta": "Fecha de ingreso", "tipo": "fecha", "obligatorio": true}, {"id": "motivo", "etiqueta": "Motivo de la visita", "tipo": "casillas", "obligatorio": true, "opciones": [{"valor": "visita_tecnica", "etiqueta": "Visita técnica"}, {"valor": "empleado_contratista", "etiqueta": "Empleado Contratista del Proyecto"}, {"valor": "inspeccion_auditoria", "etiqueta": "Inspección / Auditoría"}, {"valor": "mantenimiento", "etiqueta": "Mantenimiento / Reparación"}, {"valor": "capacitacion", "etiqueta": "Capacitación / Asesoría"}, {"valor": "entrega_equipos", "etiqueta": "Entrega / Instalación de equipos"}, {"valor": "visita_institucional", "etiqueta": "Visita institucional / Autoridad"}, {"valor": "servicios_contratados", "etiqueta": "Prestación de servicios contratados"}]}, {"id": "autorizado_por", "etiqueta": "Autorizado por", "tipo": "seleccion", "obligatorio": true, "etiquetaCual": "¿Cuál?", "opciones": [{"valor": "volador", "etiqueta": "Volador Colombia S.A.S."}, {"valor": "kluane", "etiqueta": "Kluane"}, {"valor": "temporal", "etiqueta": "Empresa Temporal"}, {"valor": "operador_aereo", "etiqueta": "Operador aéreo"}, {"valor": "contratista_proveedor", "etiqueta": "Empresa contratista / Proveedor"}, {"valor": "otra", "etiqueta": "Otra", "pideCual": true}]}, {"id": "autorizante", "etiqueta": "Nombre y cargo del autorizante", "tipo": "texto", "obligatorio": true}]}, {"id": "declaraciones", "titulo": "Declaraciones de Seguridad y Salud en el Trabajo (SST)", "campos": [{"id": "texto_declaraciones", "etiqueta": "Declaraciones de SST", "tipo": "texto_legal", "obligatorio": false, "texto": "## 3.1. Conocimiento del Riesgo\nManifiesto que he sido informado y entiendo plenamente los riesgos inherentes a las actividades desarrolladas en el área, incluyendo, pero sin limitarse a: Riesgo Operacional (Maquinaria Pesada/Perforación), Riesgos Físicos, Riesgo Biomecánico, Riesgo Locativo (Terreno Irregular/Campamento), Riesgo Biológico y Riesgo Público, Fenómenos Naturales propios del sector y la ubicación geográfica.\n## 3.2. Inducción y Compromisos\nDECLARO HABER RECIBIDO Y ENTENDIDO la inducción de seguridad específica para visitantes y me comprometo al cumplimiento irrestricto de:\n- Los protocolos de SST adoptados por VOLADOR COLOMBIA S.A.S. (alineados al Decreto 1072 de 2015 y la Res. 0312 de 2019).\n- El Reglamento de Seguridad en las Labores Mineras (Decreto 1886 de 2015), en todo lo que me sea aplicable.\n## 3.3. EPP y ARL\nDECLARO que cumplo con la obligación de portar los Elementos de Protección Personal (EPP) básicos y específicos exigidos para mi actividad. Así mismo, CERTIFICO que cuento con la afiliación vigente a una Administradora de Riesgos Laborales (ARL) o, en su defecto, con una Póliza de Seguros que cubra Accidentes Personales y Atención Médica durante mi permanencia, eximiendo a VOLADOR COLOMBIA S.A.S. de la obligación de asumir dicha cobertura, salvo por atención inicial de emergencia.\n## 3.4. Responsabilidad\nMe comprometo a asumir toda la responsabilidad por los actos u omisiones que contravengan las normas de seguridad que me han sido impartidas, manteniéndome como el único responsable ante la autoridad competente por mis faltas en el cumplimiento de los protocolos de SST."}, {"id": "acepta_declaraciones", "etiqueta": "Declaraciones", "tipo": "casillas", "obligatorio": true, "opciones": [{"valor": "acepto", "etiqueta": "Leí y acepto las declaraciones de Seguridad y Salud en el Trabajo (3.1 a 3.4)."}]}]}, {"id": "confidencialidad", "titulo": "Obligación de confidencialidad", "descripcion": "En virtud del ingreso al proyecto de exploración de VOLADOR COLOMBIA S.A.S., el visitante reconoce y acepta las siguientes obligaciones.", "campos": [{"id": "texto_confidencialidad", "etiqueta": "Obligación de confidencialidad", "tipo": "texto_legal", "obligatorio": false, "texto": "## 4.1. Información Confidencial\nSe entiende por Información Confidencial toda aquella que el visitante conozca, observe, escuche o acceda durante su permanencia en el proyecto, incluyendo, sin limitación: datos geológicos, resultados de exploración, coordenadas y extensión de las áreas mineras, tecnologías y procesos operativos, información técnica o científica, datos financieros, contratos, estructura organizacional, información sobre proveedores y contratistas, y cualquier otro dato que no sea de dominio público.\n## 4.2. Obligaciones del Visitante\nEl visitante se obliga a: (i) guardar estricta reserva sobre la Información Confidencial a la que tenga acceso; (ii) no divulgar, reproducir, copiar, fotografiar, grabar ni transmitir por ningún medio dicha información sin autorización previa y escrita de VOLADOR COLOMBIA S.A.S.; (iii) no utilizar la Información Confidencial para beneficio propio o de terceros; y (iv) informar de inmediato a VOLADOR COLOMBIA S.A.S. en caso de divulgación accidental o no autorizada.\n## 4.3. Restricción de Dispositivos y Registros\nQueda prohibido el uso de cámaras, dispositivos de grabación, drones u otros equipos de captación de imágenes o sonido dentro del área del proyecto, salvo autorización expresa y escrita del responsable del sitio.\n## 4.4. Vigencia\nLa obligación de confidencialidad se extiende por un período de CINCO (5) AÑOS contados a partir de la fecha de la visita, o indefinidamente respecto de información que constituya secreto empresarial conforme a la Ley 256 de 1996 y el Decreto 410 de 1971 (Código de Comercio).\n## 4.5. Consecuencias del Incumplimiento\nEl incumplimiento de las obligaciones de confidencialidad dará lugar a las acciones civiles, comerciales y penales que correspondan conforme a la legislación colombiana, incluyendo la responsabilidad por los perjuicios causados a VOLADOR COLOMBIA S.A.S."}, {"id": "acepta_confidencialidad", "etiqueta": "Confidencialidad", "tipo": "casillas", "obligatorio": true, "opciones": [{"valor": "acepto", "etiqueta": "Leí y acepto la obligación de confidencialidad (4.1 a 4.5)."}]}]}], "firma": {"etiqueta": "Firma del visitante"}}$sst065$::jsonb)
  on conflict (empresa_id, codigo) do nothing;
  insert into public.formatos (empresa_id, codigo, titulo, proceso, version, fecha_version, esquema)
  values (v_empresa, 'SST-FOR-106', 'Inducción en Seguridad y Salud en el Trabajo para contratistas, visitantes y personal externo',
          'SISTEMA DE GESTIÓN EN SEGURIDAD Y SALUD EN EL TRABAJO', '003', '19-10-2026', $sst106${"secciones": [{"id": "participante", "titulo": "Datos del participante", "campos": [{"id": "fecha", "etiqueta": "Fecha", "tipo": "fecha", "obligatorio": true, "prellenarDesde": "fecha_hoy"}, {"id": "nombre", "etiqueta": "Nombre completo", "tipo": "texto", "obligatorio": true, "prellenarDesde": "nombre"}, {"id": "documento", "etiqueta": "Documento / Pasaporte", "tipo": "texto", "obligatorio": true, "prellenarDesde": "cedula"}, {"id": "empresa", "etiqueta": "Empresa", "tipo": "texto", "obligatorio": true, "prellenarDesde": "empresa_contratista"}, {"id": "cargo", "etiqueta": "Cargo / actividad", "tipo": "texto", "obligatorio": true, "prellenarDesde": "cargo"}, {"id": "telefono", "etiqueta": "Teléfono", "tipo": "texto", "obligatorio": true}, {"id": "emergencia", "etiqueta": "Contacto de emergencia (nombre y número telefónico)", "tipo": "texto", "obligatorio": true, "equivalente": {"formato": "SST-FOR-057", "campo": "emergencia"}}, {"id": "tipo_ingreso", "etiqueta": "Tipo de ingreso", "tipo": "seleccion", "obligatorio": true, "etiquetaCual": "¿Cuál?", "opciones": [{"valor": "visitante", "etiqueta": "Visitante"}, {"valor": "contratista", "etiqueta": "Contratista"}, {"valor": "proveedor", "etiqueta": "Proveedor"}, {"valor": "otro", "etiqueta": "Otro", "pideCual": true}]}]}, {"id": "sitios", "titulo": "Sitio(s) a visitar / frente(s) de trabajo", "campos": [{"id": "sitios", "etiqueta": "Sitio(s) a visitar", "tipo": "casillas", "obligatorio": true, "opciones": [{"valor": "campamento_quibdo", "etiqueta": "Campamento Quibdó"}, {"valor": "plataformas_perforacion", "etiqueta": "Plataforma(s) de perforación"}, {"valor": "finca_2", "etiqueta": "Finca 2 - Logística / Helipuerto"}, {"valor": "bodega_geologia", "etiqueta": "Bodega de Geología - San Vicente"}, {"valor": "oficina_medellin", "etiqueta": "Oficina Medellín"}, {"valor": "otro", "etiqueta": "Otro"}]}, {"id": "otro_sitio", "etiqueta": "Otro sitio (si marcaste «Otro»)", "tipo": "texto", "obligatorio": false}]}, {"id": "reglas", "titulo": "Reglas generales del proyecto", "campos": [{"id": "texto_reglas", "etiqueta": "Reglas generales del proyecto", "tipo": "texto_legal", "obligatorio": false, "texto": "- Cumplir la inducción y las instrucciones del personal responsable del frente.\n- Portar y utilizar los EPP definidos para el área o actividad; no ingresar a zonas restringidas sin autorización.\n- Reportar inmediatamente actos o condiciones inseguras, incidentes, accidentes, derrames, fauna o emergencias.\n- Mantener orden y aseo, respetar demarcación, rutas peatonales, puntos de encuentro y equipos de emergencia.\n- No operar equipos, vehículos, maquinaria, tableros, químicos o herramientas sin autorización y competencia.\n- Ante tormenta eléctrica, emergencia o restricción operacional, suspender la actividad y seguir las instrucciones del proyecto.\n- Está prohibido el ingreso, consumo, porte, distribución o permanencia bajo los efectos de bebidas alcohólicas, sustancias psicoactivas o cualquier sustancia que pueda alterar las capacidades físicas o mentales dentro de las instalaciones, frentes de trabajo, campamentos, vehículos y demás áreas del proyecto.\n## Jerarquía de controles utilizada en este formato\n- Controles de ingeniería\n- Controles administrativos\n- EPP"}]}, {"id": "peligros", "titulo": "Peligros, controles y medidas preventivas por frente de trabajo", "descripcion": "Lee los peligros del o los sitios que vas a visitar.", "campos": [{"id": "peligros_quibdo", "etiqueta": "Campamento Quibdó", "tipo": "texto_legal", "obligatorio": false, "texto": "## Campamento Quibdó\nRequisito de ingreso Quibdó: Verificar antes del ingreso el esquema de vacunación exigido por el proyecto, incluyendo fiebre amarilla cuando aplique, además de los requisitos documentales y de seguridad definidos.\n- Biológico: Vectores, agua estancada, insectos, arácnidos, fauna silvestre, hongos y alimentos/agua contaminados. Afectación: Malaria, dengue, leishmaniasis, picaduras, mordeduras, infecciones gastrointestinales o dérmicas. Controles: Ingeniería: toldillos y barreras físicas; manejo de aguas estancadas y saneamiento. Administrativos: vigilancia de condiciones; reporte de aguas estancadas/fauna; higiene de manos; esquema de vacunación exigido para ingreso. EPP / requisitos: Repelente, ropa de manga larga, botas; polainas cuando aplique.\n- Condiciones locativas: Terreno irregular, húmedo, fangoso, senderos, desniveles y superficies resbalosas. Afectación: Caídas, golpes, contusiones, esguinces o fracturas. Controles: Ingeniería: rutas/senderos definidos y señalizados; iluminación en zonas de tránsito. Administrativos: inspecciones; orden y aseo; restricción de tránsito por zonas no autorizadas. EPP / requisitos: Botas de seguridad antideslizantes; casco según área.\n- Fenómenos naturales / clima: Lluvia intensa, tormentas eléctricas, calor, humedad y cambios de visibilidad. Afectación: Descarga atmosférica, caídas, deshidratación, fatiga o lesiones graves. Controles: Ingeniería: refugios/estructuras seguras disponibles. Administrativos: monitoreo meteorológico; suspensión de actividades exteriores según alerta/protocolo; hidratación y pausas. EPP / requisitos: Impermeable, botas antideslizantes, ropa adecuada.\n- Incendio: Instalaciones eléctricas, combustibles, cocción y materiales combustibles. Afectación: Quemaduras, inhalación de humo, lesiones graves. Controles: Ingeniería: extintores y equipos de emergencia; instalaciones protegidas. Administrativos: plan de emergencias; inspecciones; control de fuentes de ignición; rutas y punto de encuentro. EPP / requisitos: Según respuesta de emergencia y actividad.\n- Riesgo público: Desplazamientos y permanencia en zona rural/selvática. Afectación: Afectación a la integridad personal, restricciones de movilidad, estrés. Controles: Ingeniería: medios de comunicación disponibles. Administrativos: servicio de monitoreo; coordinación logística; restricción de desplazamientos no autorizados; comunicación permanente. EPP / requisitos: Según actividad y frente."}, {"id": "peligros_plataformas", "etiqueta": "Plataformas de perforación", "tipo": "texto_legal", "obligatorio": false, "texto": "## Plataformas de perforación\n- Operación heliportada: Aproximación a helicóptero, rotor, carga externa, longline, gancho y maniobras de carga/pasajeros. Afectación: Golpes, atrapamientos, caída de carga, lesiones graves o fatales, exposición a ruido/estática. Controles: Ingeniería: equipos certificados de izaje y accesorios; sistemas de liberación de carga. Administrativos: briefing; ATS antes de preparar/manipular carga o embarcar pasajeros; solo personal autorizado; señales y comunicación del Load Master; zonas de exclusión. EPP / requisitos: Casco, gafas, guantes, botas, protección auditiva; demás EPP definido.\n- Mecánico / maquinaria de perforación: Taladro, partes móviles, herramientas, cables, mangueras y equipos. Afectación: Atrapamientos, golpes, cortes, proyección de partículas. Controles: Ingeniería: guardas y protecciones de equipos; paradas de emergencia cuando aplique. Administrativos: acceso restringido; inspecciones preoperacionales; procedimientos y ATS. EPP / requisitos: Casco, gafas, guantes, botas, protección facial/auditiva según tarea.\n- Ruido: Helicóptero, taladro y maquinaria. Afectación: Fatiga auditiva, hipoacusia, dificultad de comunicación. Controles: Ingeniería: mantenimiento de equipos. Administrativos: restricción de exposición y señalización de áreas. EPP / requisitos: Protección auditiva tipo copa o inserción según evaluación.\n- Locativo / terreno: Superficie irregular, humedad, vegetación y tránsito entre equipos. Afectación: Caídas, golpes, esguinces. Controles: Ingeniería: pasos y áreas de trabajo definidos. Administrativos: orden y aseo; inspecciones; control de acceso. EPP / requisitos: Botas antideslizantes, casco.\n- Biológico: Fauna, insectos y vectores de zona selvática. Afectación: Picaduras, mordeduras, malaria y otras enfermedades tropicales. Controles: Ingeniería: barreras físicas cuando aplique. Administrativos: inspección del área; reporte de fauna; medidas de control vectorial. EPP / requisitos: Repelente, manga larga, polainas cuando aplique.\n- Tormenta eléctrica / clima: Trabajo a cielo abierto. Afectación: Descarga atmosférica, caídas o lesiones graves. Controles: Ingeniería: refugio seguro definido. Administrativos: monitoreo meteorológico; suspensión de operación según protocolo. EPP / requisitos: Impermeable y botas antideslizantes."}, {"id": "peligros_finca_2", "etiqueta": "Finca 2 - Logística / Helipuerto", "tipo": "texto_legal", "obligatorio": false, "texto": "## Finca 2 - Logística / Helipuerto\n- Operación heliportada: Abordaje, descenso, rotor, carga externa, gancho y maniobras en helipuerto. Afectación: Golpes, atrapamientos, exposición a ruido, lesiones graves o fatales. Controles: Ingeniería: equipos de izaje inspeccionados; sistemas de liberación y zonas operacionales definidas. Administrativos: Consentimiento para operación Heliportada, briefing y ATS; control de pasajeros/carga; Load Master autorizado; verificación positiva y comunicación operativa. EPP / requisitos: Casco, gafas, guantes, botas y protección auditiva.\n- Químico - JET A-1 / combustibles: Trasiego, almacenamiento y reabastecimiento de combustible. Afectación: Irritación, dermatitis, intoxicación, incendio o explosión. Controles: Ingeniería: bomba/equipo dedicado; contenedores y sistema de transferencia adecuados; extintor cercano; kit de derrames. Administrativos: ATS de reabastecimiento; control de fuentes de ignición; inspección y acceso restringido. EPP / requisitos: Guantes compatibles, gafas/careta según tarea, botas y ropa de trabajo.\n- Incendio / explosión: Combustibles, operación aeronáutica y equipos eléctricos. Afectación: Quemaduras, inhalación de humo, lesiones graves. Controles: Ingeniería: extintores disponibles y señalizados. Administrativos: plan de emergencias; inspecciones; control de ignición y combustible. EPP / requisitos: Según tarea y respuesta a emergencia.\n- Tránsito interno: Ingreso/salida de vehículos, carga y descarga. Afectación: Atropellamiento, golpes, fracturas. Controles: Ingeniería: rutas y zonas de maniobra definidas. Administrativos: control de ingreso; coordinación de maniobras; velocidad controlada. EPP / requisitos: Botas, casco y chaleco reflectivo cuando aplique.\n- Clima / tormenta eléctrica: Operación exterior y helipuerto. Afectación: Descarga atmosférica, caída, lesiones graves. Controles: Ingeniería: zonas seguras definidas. Administrativos: monitoreo y suspensión de actividades según alerta. EPP / requisitos: Impermeable, botas antideslizantes."}, {"id": "peligros_bodega", "etiqueta": "Bodega de Geología - San Vicente", "tipo": "texto_legal", "obligatorio": false, "texto": "## Bodega de Geología - San Vicente\n- Biomecánico: Manipulación de cajas de núcleos, bolsas de muestras y posturas de logueo. Afectación: Lumbalgia, fatiga muscular, tendinitis, esguinces. Controles: Ingeniería: estanterías con rodillos en Logueo 1; plataforma elevadora en almacenamiento. Administrativos: técnicas de manipulación; apoyo entre personas; pausas activas; orden y pasillos libres. EPP / requisitos: Botas, guantes; casco/chaleco según área.\n- Mecánico / corte: Máquinas de corte, partes móviles y proyección de partículas. Afectación: Cortes, atrapamientos, lesiones oculares/faciales. Controles: Ingeniería: guardas; botón de emergencia; cabina insonorizada; corte con agua. Administrativos: ingreso restringido; operación solo por personal autorizado; inspección preoperacional. EPP / requisitos: Casco, botas, guantes, gafas y careta facial.\n- Ruido: Operación de cortadoras. Afectación: Hipoacusia, fatiga auditiva, estrés. Controles: Ingeniería: cabina con material insonorizado. Administrativos: acceso restringido; señalización y control de exposición. EPP / requisitos: Doble protección auditiva: inserción + copa.\n- Químico / material particulado: Corte de núcleos, HCl al 5% en logueo, lodos y otros productos del laboratorio. Afectación: Irritación respiratoria/ocular, quemadura química, dermatitis. Controles: Ingeniería: extractores/ventilación; corte con agua; lavaojos de emergencia; tanques para lodos. Administrativos: FDS y rotulado SGA; kit de derrames; segregación de residuos peligrosos; acceso controlado. EPP / requisitos: Respirador con filtro cuando aplique, gafas, careta y guantes compatibles.\n- Radiación ionizante - XRF: Medición con equipo XRF durante logueo. Afectación: Exposición innecesaria a radiación y afectación tisular. Controles: Ingeniería: equipo con controles propios de seguridad. Administrativos: operador autorizado; procedimiento; restricción de terceros durante medición. EPP / requisitos: Según procedimiento del equipo; gafas y guantes de trabajo.\n- Tránsito / vehículos: Ingreso de camiones y uso de Raptor para traslado de muestras entre bodegas. Afectación: Atropellamiento, colisión, golpes o fracturas. Controles: Ingeniería: senderos peatonales y zonas demarcadas. Administrativos: control de ingreso; coordinación de desplazamientos; velocidad y maniobras controladas. EPP / requisitos: Botas; casco/chaleco reflectivo según zona.\n- Tormenta eléctrica / radiación UV: Desplazamientos exteriores y permanencia en senderos. Afectación: Descarga atmosférica, quemadura solar, deslumbramiento, caída. Controles: Ingeniería: 6 pararrayos, apantallamiento y red de cobre subterránea. Administrativos: alerta temprana Keraunos; radios; suspensión de actividades exteriores; bloqueador solar. EPP / requisitos: Botas, gafas con filtro UV; impermeable cuando aplique.\n- Locativo: Gravilla, desniveles, senderos, racks y zona de pozo séptico. Afectación: Caídas, golpes, contusiones, fracturas. Controles: Ingeniería: barandas, rutas demarcadas, pasillos definidos. Administrativos: señalización; inspecciones; orden y aseo; prohibición de pisar/permanecer sobre pozo séptico. EPP / requisitos: Botas antideslizantes; casco según zona.\n- Incendio / emergencia: Equipos eléctricos, materiales combustibles y operación de laboratorio/corte. Afectación: Quemaduras, inhalación de humo, lesiones. Controles: Ingeniería: extintores, lavaojos, área de primeros auxilios, botiquín, camilla y DEA. Administrativos: plan de emergencias; punto de encuentro; inspecciones y rutas. EPP / requisitos: Según actividad y respuesta de emergencia.\n- Riesgo público: Traslado hacia finca rural y permanencia en sede. Afectación: Afectación a la integridad o movilidad. Controles: Ingeniería: radios y medios de comunicación. Administrativos: vigilancia privada; monitoreo 24/7; planificación de visitas con Servicio de Monitoreo; seguimiento logístico por WhatsApp. EPP / requisitos: Según actividad."}, {"id": "peligros_oficina", "etiqueta": "Oficina Medellín", "tipo": "texto_legal", "obligatorio": false, "texto": "## Oficina Medellín\n- Biomecánico: Trabajo sentado, computador, posturas prolongadas y movimientos repetitivos. Afectación: Dolor lumbar/cervical, fatiga visual y molestias de miembros superiores. Controles: Ingeniería: puestos de trabajo y sillas ajustables. Administrativos: pausas activas; ajuste ergonómico; organización del trabajo. EPP / requisitos: Calzado cerrado; gafas si se requieren.\n- Eléctrico: Computadores, tomas, regletas y equipos de oficina. Afectación: Choque eléctrico, quemaduras. Controles: Ingeniería: instalaciones y protecciones eléctricas. Administrativos: mantenimiento; no sobrecargar tomas; no intervenir sin autorización. EPP / requisitos: No aplica específico; calzado cerrado.\n- Incendio: Equipos eléctricos y materiales combustibles. Afectación: Quemaduras, inhalación de humo. Controles: Ingeniería: extintor ABC por piso y CO₂ en cuarto técnico; sistemas de alerta del edificio. Administrativos: plan de emergencias; rutas; simulacros; punto de encuentro en plazoleta frente al Hotel Estelar. EPP / requisitos: Según brigada/evacuación.\n- Sismo / emergencia: Movimiento sísmico o evacuación del edificio. Afectación: Golpes, caídas, lesiones graves. Controles: Ingeniería: sistemas del edificio y rutas de evacuación. Administrativos: plan de emergencias; punto de encuentro; instrucciones de evacuación. EPP / requisitos: Según evacuación.\n- Locativo: Pasillos, puertas, cambios de superficie y obstáculos. Afectación: Caídas, golpes, contusiones. Controles: Ingeniería: rutas y salidas definidas. Administrativos: orden y aseo; inspecciones; mantener salidas despejadas. EPP / requisitos: Calzado cerrado.\n- Psicosocial: Carga mental, coordinación, reuniones y demandas laborales. Afectación: Estrés, fatiga mental, ansiedad. Controles: Ingeniería: no aplica. Administrativos: organización del trabajo; comunicación; pausas y canales de apoyo. EPP / requisitos: No aplica."}]}, {"id": "constancia", "titulo": "Constancia de inducción y compromiso", "campos": [{"id": "texto_constancia", "etiqueta": "Constancia de inducción y compromiso", "tipo": "texto_legal", "obligatorio": false, "texto": "Declaro que recibí la inducción en Seguridad y Salud en el Trabajo correspondiente al/los sitio(s) seleccionados en este formato. Fui informado(a) sobre los principales peligros, fuentes generadoras, posibles afectaciones a la salud, controles de ingeniería y administrativos, EPP requerido, medidas de emergencia y obligaciones de reporte aplicables durante mi visita o ejecución de actividades. Me comprometo a cumplir las normas de seguridad de Volador Colombia S.A.S., los controles del proyecto, las rutas autorizadas, las restricciones operacionales y las instrucciones del personal responsable.\nSocializado por: Eliana Patricia Bustamante Aguilar — Coordinadora SG-SST – Volador Colombia S.A.S."}, {"id": "acepta_constancia", "etiqueta": "Constancia", "tipo": "casillas", "obligatorio": true, "opciones": [{"valor": "acepto", "etiqueta": "Declaro que recibí la inducción y me comprometo a cumplir las normas de seguridad del proyecto."}]}]}], "firma": {"etiqueta": "Firma del participante"}}$sst106$::jsonb)
  on conflict (empresa_id, codigo) do nothing;
  select f.id into v_sst065 from public.formatos f where f.empresa_id = v_empresa and f.codigo = 'SST-FOR-065';
  select f.id into v_sst106 from public.formatos f where f.empresa_id = v_empresa and f.codigo = 'SST-FOR-106';
  select f.id into v_th011  from public.formatos f where f.empresa_id = v_empresa and f.codigo = 'TH-FOR-011';
  select f.id into v_sst057 from public.formatos f where f.empresa_id = v_empresa and f.codigo = 'SST-FOR-057';

  select s.id into v_s1 from public.secciones s where s.programa_id = v_programa and s.orden = 1;
  if v_s1 is null then
    insert into public.secciones (programa_id, nombre, descripcion, orden)
    values (v_programa, 'Inducción de seguridad', 'Mira el video, presenta la evaluación y la asistencia se registra sola.', 1)
    returning id into v_s1;
  end if;
  select s.id into v_s2 from public.secciones s where s.programa_id = v_programa and s.orden = 2;
  if v_s2 is null then
    insert into public.secciones (programa_id, nombre, descripcion, orden)
    values (v_programa, 'Formatos', 'Diligencia y firma los formatos de ingreso.', 2)
    returning id into v_s2;
  end if;
  select s.id into v_s3 from public.secciones s where s.programa_id = v_programa and s.orden = 3;
  if v_s3 is null then
    insert into public.secciones (programa_id, nombre, descripcion, orden)
    values (v_programa, 'Documentos', 'Adjunta tus soportes (PDF, JPG o PNG, máximo 10 MB). Si no tienes alguno, indícalo.', 3)
    returning id into v_s3;
  end if;

  insert into public.actividades (seccion_id, tipo, codigo, titulo, descripcion, orden, obligatoria, curso_id, config)
  select * from (values
    (v_s1, 'modulo', null, 'Inducción de seguridad para visitantes',
          'Video de inducción y evaluación (7 preguntas, aprueba con 80 de 100 puntos).', 1, true, v_curso,
          '{"evaluacion": true, "peligros": false}'::jsonb)
  ) as v (seccion_id, tipo, codigo, titulo, descripcion, orden, obligatoria, curso_id, config)
  where not exists (select 1 from public.actividades a where a.seccion_id = v.seccion_id and a.orden = v.orden);

  insert into public.actividades (seccion_id, tipo, codigo, titulo, descripcion, orden, obligatoria, formato_id, config)
  select * from (values
    (v_s2, 'formato', 'TH-FOR-011', 'Autorización de datos personales y uso de imagen', null, 1, true, v_th011,
     '{"peso": 39400, "formato": "docx", "duracion": 3, "modalidad": "download-sign-email", "archivo_url": "/docs/sst/th-for-011-autorizacion-tratamiento-datos-uso-imagen.docx", "nombre_archivo": "TH-FOR-011 Formato Autorización para el tratamiento de datos personales y uso de imagen.docx", "requiere_firma": true}'::jsonb),
    (v_s2, 'formato', 'SST-FOR-057', 'Reporte de condiciones de salud', null, 2, true, v_sst057,
     '{"peso": 44104, "formato": "docx", "duracion": 5, "modalidad": "download-sign-email", "archivo_url": "/docs/sst/sst-for-057-reporte-condiciones-salud.docx", "nombre_archivo": "SST-FOR-057 Reporte de condiciones de salud.docx", "requiere_firma": true}'::jsonb),
    (v_s2, 'formato', 'SST-FOR-065', 'Autorización de visitantes a proyectos', null, 3, true, v_sst065,
     '{"peso": 131554, "formato": "docx", "duracion": 5, "modalidad": "download-sign-email", "archivo_url": "/docs/sst/sst-for-065-autorizacion-visitantes.docx", "nombre_archivo": "SST-FOR-065 Formato autorización de visitantes a proyectos v.5.docx", "requiere_firma": true}'::jsonb),
    (v_s2, 'formato', 'SST-FOR-106', 'Inducción en SST y consentimiento', null, 4, true, v_sst106,
     '{"peso": 103914, "formato": "docx", "duracion": 10, "modalidad": "download-sign-email", "archivo_url": "/docs/sst/sst-for-106-induccion-sst-consentimiento.docx", "nombre_archivo": "SST-FOR-106 Inducción en SST y Consentimiento.docx", "requiere_firma": true}'::jsonb)
  ) as v (seccion_id, tipo, codigo, titulo, descripcion, orden, obligatoria, formato_id, config)
  where not exists (select 1 from public.actividades a where a.seccion_id = v.seccion_id and a.orden = v.orden);

  insert into public.actividades (seccion_id, tipo, codigo, titulo, descripcion, orden, obligatoria, config)
  select * from (values
    (v_s3, 'documento', null, 'Cédula', 'Documento de identidad por ambas caras.', 1, true, '{"requisito": "cedula"}'::jsonb),
    (v_s3, 'documento', null, 'Seguridad social', 'Certificado de afiliación vigente, con su fecha de vigencia.', 2, true, '{"requisito": "seguridad_social"}'::jsonb),
    (v_s3, 'documento', null, 'Certificado de afiliación ARL', 'Certificado de tu ARL con la clase de riesgo y la fecha de expedición.', 3, true, '{"requisito": "arl_afiliacion", "vigencia_dias": 30, "permite_no_posee": false}'::jsonb),
    (v_s3, 'documento', null, 'Concepto de aptitud médica laboral', 'Solo el certificado de aptitud que te entregó el médico, sin historia clínica ni exámenes.', 4, true, '{"requisito": "aptitud_medica", "vigencia_dias": 365, "permite_no_posee": false}'::jsonb),
    (v_s3, 'documento', null, 'Entrega de EPP', 'Registro de entrega de elementos de protección personal.', 5, true, '{"requisito": "entrega_epp"}'::jsonb),
    (v_s3, 'documento', null, 'Inducción de tu empresa', 'Registro de asistencia a la inducción propia de la empresa contratista.', 6, true, '{"requisito": "induccion_empresa"}'::jsonb),
    (v_s3, 'documento', null, 'Esquema de vacunación', 'Carné de cada dosis: tétano (3) y fiebre amarilla (1).', 7, true, '{"requisito": "vacunas"}'::jsonb)
  ) as v (seccion_id, tipo, codigo, titulo, descripcion, orden, obligatoria, config)
  where not exists (select 1 from public.actividades a where a.seccion_id = v.seccion_id and a.orden = v.orden);
end;
$$;

-- ── Estado de los contratistas de prueba (0014) ─────────────────────────────────────────────────────────────
-- El primero (Perforador) tiene la inducción aprobada y los documentos aprobados (la seguridad social vence en 10
-- días: aparece en las alertas); le faltan los 4 formatos digitales, que se firman en la app (un seed no puede
-- generar su PDF firmado), y los certificados de ARL y de aptitud médica (0036). El segundo (Ayudante de sondeo) tiene NOVEDADES: dos "No poseo
-- este documento" y la seguridad social rechazada. Sin archivos en Storage (un seed SQL no puede subirlos): los
-- soportes se suben desde la app. Idempotente: vuelve a dejar ese estado.
do $$
declare
  v_empresa  uuid;
  v_curso    uuid;
  v_listo    uuid;
  v_novedad  uuid;
  v_version  uuid;
  v_ids      uuid[];
begin
  select id into v_empresa from public.empresas where codigo_acceso = 'VOLADOR';
  select a.curso_id into v_curso
  from public.programas p
  join public.secciones s on s.programa_id = p.id
  join public.actividades a on a.seccion_id = s.id
  where p.empresa_id = v_empresa and p.audiencia = 'contratista' and p.activo and a.tipo = 'modulo'
  limit 1;
  select id into v_listo from public.trabajadores
  where empresa_id = v_empresa and tipo = 'Contratista' and cargo = 'Perforador' and fecha_expedicion = '2011-04-18';
  select id into v_novedad from public.trabajadores
  where empresa_id = v_empresa and tipo = 'Contratista' and cargo = 'Ayudante de sondeo' and fecha_expedicion = '2013-09-02';
  if v_curso is null or v_listo is null or v_novedad is null then
    return;
  end if;
  select array_agg(id order by orden) into v_ids from public.preguntas where curso_id = v_curso and activa;

  -- Inducción del primero: video completo y evaluación aprobada (86/100).
  insert into public.progreso_video (trabajador_id, curso_id, segundos_vistos, max_posicion, porcentaje, completado_at)
  select v_listo, c.id, c.duracion_seg, c.duracion_seg, 100, now() from public.cursos c where c.id = v_curso
  on conflict (trabajador_id, curso_id, ciclo) do update
    set segundos_vistos = excluded.segundos_vistos, max_posicion = excluded.max_posicion,
        porcentaje = 100, completado_at = coalesce(public.progreso_video.completado_at, now());
  -- El intento y la asignación van en la versión publicada de la evaluación (0016: `intentos.version_id`).
  select v.id into v_version from public.evaluacion_versiones v where v.curso_id = v_curso and v.estado = 'publicado';
  insert into public.evaluacion_asignaciones (trabajador_id, curso_id, version_id)
  values (v_listo, v_curso, v_version)
  on conflict do nothing;
  if not exists (select 1 from public.intentos where trabajador_id = v_listo and curso_id = v_curso and aprobado) then
    insert into public.intentos (trabajador_id, curso_id, version_id, preguntas_ids, iniciado_at, finalizado_at, puntaje,
                                 total, aprobado)
    values (v_listo, v_curso, v_version, v_ids, now() - interval '20 minutes', now() - interval '12 minutes', 86, 100,
            true);
  end if;

  -- Las vacunas son dato sensible (0037) y su estado sale de las dosis cargadas: aquí van como novedad.
  insert into public.contratista_requisitos
    (trabajador_id, requisito, estado, fecha_vigencia, no_posee_motivo, novedad_at, novedad_aceptada_at,
     rechazo_motivo, enviado_at, revisado_at, sensible)
  select d.*, d.requisito like 'vacuna\_%'
  from (values
    (v_listo, 'cedula',                 'aprobado', null, null, null, null, null, now(), now()),
    (v_listo, 'seguridad_social',       'aprobado', current_date + 10, null, null, null, null, now(), now()),
    (v_listo, 'entrega_epp',            'aprobado', null, null, null, null, null, now(), now()),
    (v_listo, 'induccion_empresa',      'aprobado', null, null, null, null, null, now(), now()),
    (v_listo, 'vacuna_tetano',          'no_posee', null, 'El carné está en trámite.', now(), now(), null, null, now()),
    (v_listo, 'vacuna_fiebre_amarilla', 'no_posee', null, 'No he viajado a zonas que la exijan.', now(), now(), null, null, now()),
    (v_novedad, 'seguridad_social',     'rechazado', current_date + 5, null, null, null,
       'El certificado no muestra la fecha de vigencia de la afiliación.', now(), now()),
    (v_novedad, 'induccion_empresa',    'no_posee', null, 'Mi empresa no hizo una inducción propia.', now(), null, null, null, null),
    (v_novedad, 'vacuna_tetano',        'no_posee', null, 'Perdí el carné de vacunación.', now(), null, null, null, null)
  ) as d (trabajador_id, requisito, estado, fecha_vigencia, no_posee_motivo, novedad_at, novedad_aceptada_at,
          rechazo_motivo, enviado_at, revisado_at)
  on conflict (trabajador_id, requisito) do update
    set estado = excluded.estado, fecha_vigencia = excluded.fecha_vigencia, no_posee_motivo = excluded.no_posee_motivo,
        novedad_at = excluded.novedad_at, novedad_aceptada_at = excluded.novedad_aceptada_at,
        rechazo_motivo = excluded.rechazo_motivo, enviado_at = excluded.enviado_at, revisado_at = excluded.revisado_at,
        sensible = excluded.sensible,
        updated_at = now();
end;
$$;

-- ── Capacitación ETV en los dos programas (migración 0026; mismo bloque) ─────────────────────────────────────
-- En una base nueva las migraciones corren antes que este seed (sin empresas ni programas), así que se repite aquí:
-- curso + video de Stream + evaluación de 10 preguntas publicada, y una versión nueva de cada programa con el
-- módulo al final. Idempotente.
do $$
declare
  c_titulo      constant text    := 'Prevención de enfermedades transmitidas por vectores';
  c_descripcion constant text    := 'Proyecto Cobrasco. Verifica la comprensión de las medidas de autocuidado, prevención de picaduras, identificación de criaderos y reporte de riesgos.';
  c_stream_uid  constant text    := 'df2f945a278a543d0fcc8d4f319fd8d0';
  c_duracion    constant integer := 406;
  c_preguntas   constant jsonb   := $etv$[
    {"orden": 1, "puntos": 10, "enunciado": "Si al acostarse no observa mosquitos dentro de la carpa, ¿qué debe hacer?", "opciones": [
      {"texto": "Dormir sin toldillo y usarlo si aparecen mosquitos.", "correcta": false},
      {"texto": "Utilizar siempre el toldillo al dormir, aunque no observe mosquitos.", "correcta": true},
      {"texto": "Usarlo únicamente cuando haya llovido.", "correcta": false},
      {"texto": "Reservarlo para quienes hayan tenido malaria.", "correcta": false}]},
    {"orden": 2, "puntos": 10, "enunciado": "Antes de utilizar el toldillo, ¿qué debe verificar?", "opciones": [
      {"texto": "Que cubra únicamente cabeza y hombros.", "correcta": false},
      {"texto": "Que tenga una abertura para ventilar.", "correcta": false},
      {"texto": "Que esté instalado, aunque tenga agujeros.", "correcta": false},
      {"texto": "Que esté bien instalado, sin roturas ni aberturas por donde entren mosquitos.", "correcta": true}]},
    {"orden": 3, "puntos": 10, "enunciado": "¿Cómo debe utilizar y reaplicar el repelente?", "opciones": [
      {"texto": "Siguiendo las instrucciones y frecuencia de reaplicación de su etiqueta.", "correcta": true},
      {"texto": "Una sola vez al iniciar el turno, sin importar su duración.", "correcta": false},
      {"texto": "Únicamente después de una picadura.", "correcta": false},
      {"texto": "Con igual frecuencia para cualquier producto.", "correcta": false}]},
    {"orden": 4, "puntos": 10, "enunciado": "¿Qué vestuario disminuye la exposición a picaduras?", "opciones": [
      {"texto": "Camiseta sin mangas y pantalón corto.", "correcta": false},
      {"texto": "Manga corta si utiliza repelente.", "correcta": false},
      {"texto": "Camisa de manga larga y pantalón largo, adecuados para la actividad.", "correcta": true},
      {"texto": "Pantalón corto si usa toldillo al dormir.", "correcta": false}]},
    {"orden": 5, "puntos": 10, "enunciado": "Después de una lluvia, ¿qué debe revisar alrededor de su carpa y en su entorno de trabajo?", "opciones": [
      {"texto": "Solo que sus objetos no se hayan mojado.", "correcta": false},
      {"texto": "Charcos, recipientes u otros puntos con agua acumulada, y reportarlos.", "correcta": true},
      {"texto": "Solo lugares donde ya haya mosquitos adultos.", "correcta": false},
      {"texto": "Solo las áreas de la inspección programada.", "correcta": false}]},
    {"orden": 6, "puntos": 10, "enunciado": "Si observa larvas en una piscina, tanque o depósito del proyecto, ¿qué debe hacer?", "opciones": [
      {"texto": "Reportar ubicación y condición a SST o Ambiental para determinar el control.", "correcta": true},
      {"texto": "Agregar por iniciativa propia cualquier producto químico.", "correcta": false},
      {"texto": "Esperar que aparezcan mosquitos adultos para informar.", "correcta": false},
      {"texto": "Vaciar el depósito sin consultar su uso ni al responsable.", "correcta": false}]},
    {"orden": 7, "puntos": 10, "enunciado": "¿Qué condición requiere un reporte preventivo?", "opciones": [
      {"texto": "Tanque cerrado con mantenimiento al día.", "correcta": false},
      {"texto": "Toldillo íntegro y correctamente instalado.", "correcta": false},
      {"texto": "Recipiente vacío y limpio bajo cubierta.", "correcta": false},
      {"texto": "Recipiente descubierto con agua acumulada cerca de las carpas.", "correcta": true}]},
    {"orden": 8, "puntos": 10, "enunciado": "¿Cuándo deben observar el entorno y reportar condiciones que favorezcan mosquitos?", "opciones": [
      {"texto": "Solo en inspecciones programadas de SST.", "correcta": false},
      {"texto": "Únicamente cuando haya un caso de enfermedad.", "correcta": false},
      {"texto": "Habitualmente, incluso sin inspección programada y después de llover.", "correcta": true},
      {"texto": "Solo cuando Ambiental solicite apoyo.", "correcta": false}]},
    {"orden": 9, "puntos": 10, "enunciado": "Si usa toldillo correctamente, ¿qué otras medidas debe mantener?", "opciones": [
      {"texto": "Ninguna, protege durante toda la jornada.", "correcta": false},
      {"texto": "Repelente, ropa protectora y observación y reporte del entorno.", "correcta": true},
      {"texto": "Repelente solo dentro de la carpa.", "correcta": false},
      {"texto": "Solo inspecciones, la ropa protectora ya no es necesaria.", "correcta": false}]},
    {"orden": 10, "puntos": 10, "enunciado": "Al terminar la jornada y permanecer en campamento, ¿qué debe hacer?", "opciones": [
      {"texto": "Suspender medidas porque no está trabajando.", "correcta": false},
      {"texto": "Protegerse solo si observa muchos mosquitos.", "correcta": false},
      {"texto": "Esperar al siguiente turno para retomarlas.", "correcta": false},
      {"texto": "Mantener autocuidado y protección durante su permanencia, incluido el descanso.", "correcta": true}]}
  ]$etv$;
  -- Evaluación: 10 por intento, aprueba con 80 de 100 puntos, 3 intentos, orden fijo.
  c_por_intento constant integer := 10;
  c_nota_minima constant integer := 80;
  c_intentos    constant integer := 3;
  v_empresa   uuid;
  v_curso     uuid;
  v_video     uuid;
  v_version   uuid;
  v_audiencia text;
  v_publicado uuid;
  v_programa  uuid;
  v_seccion   uuid;
  q           jsonb;
begin
  for v_empresa in
    select distinct p.empresa_id from public.programas p
    where p.estado = 'publicado' and p.audiencia in ('trabajador', 'contratista')
  loop
    -- 1. Curso + video de Stream.
    select c.id into v_curso from public.cursos c where c.empresa_id = v_empresa and c.titulo = c_titulo;
    if v_curso is null then
      insert into public.cursos (empresa_id, titulo, subtitulo, video_url, duracion_seg, porcentaje_minimo, activo, requiere_peligros)
      values (v_empresa, c_titulo, 'Proyecto Cobrasco', null, null, 95, true, false)
      returning id into v_curso;
    end if;

    insert into public.videos (empresa_id, titulo, stream_uid, estado, duracion_seg, porcentaje_minimo, origen)
    values (v_empresa, c_titulo, c_stream_uid, 'listo', c_duracion, 95, 'manual')
    on conflict (empresa_id, stream_uid) do update
      set estado = 'listo', duracion_seg = coalesce(public.videos.duracion_seg, excluded.duracion_seg), updated_at = now()
      where public.videos.estado <> 'listo';
    select v.id into v_video from public.videos v where v.empresa_id = v_empresa and v.stream_uid = c_stream_uid;
    update public.cursos set video_id = v_video where id = v_curso and video_id is distinct from v_video;

    -- 2. Evaluación (solo si el curso aún no tiene versiones): borrador, preguntas y publicación.
    if not exists (select 1 from public.evaluacion_versiones v where v.curso_id = v_curso) then
      v_version := public.contenido_borrador_evaluacion(v_curso, null);
      update public.evaluacion_versiones
      set preguntas_por_intento = c_por_intento, nota_minima = c_nota_minima, modo_nota = 'puntaje',
          max_intentos = c_intentos, orden_fijo = true, updated_at = now()
      where id = v_version;
      for q in select value from jsonb_array_elements(c_preguntas) order by (value ->> 'orden')::integer loop
        perform public.contenido_crear_pregunta(
          v_version,
          v_curso,
          jsonb_build_object('tipo', 'unica', 'enunciado', q ->> 'enunciado', 'ayuda', null, 'seleccionar', null,
                             'grupos', null, 'califica', true, 'puntos', (q ->> 'puntos')::integer),
          (select jsonb_agg(jsonb_build_object('texto', o ->> 'texto', 'es_correcta', (o ->> 'correcta')::boolean,
                                               'grupo', null, 'fija', false) order by n)
           from jsonb_array_elements(q -> 'opciones') with ordinality as x (o, n))
        );
      end loop;
      perform public.contenido_publicar_evaluacion(v_version, null);
    end if;

    -- 3. Nueva versión de cada programa con el módulo al final.
    foreach v_audiencia in array array['trabajador', 'contratista'] loop
      select p.id into v_publicado from public.programas p
      where p.empresa_id = v_empresa and p.audiencia = v_audiencia and p.estado = 'publicado';
      if v_publicado is null then continue; end if;
      if exists (
        select 1 from public.actividades a join public.secciones s on s.id = a.seccion_id
        where s.programa_id = v_publicado and a.curso_id = v_curso
      ) then continue; end if;
      if exists (
        select 1 from public.programas p
        where p.empresa_id = v_empresa and p.audiencia = v_audiencia and p.estado = 'borrador'
      ) then
        raise exception 'ETV: el programa de % tiene un borrador abierto en el gestor de contenido; publícalo o descártalo y vuelve a aplicar la migración', v_audiencia;
      end if;

      v_programa := public.contenido_borrador_programa(v_empresa, v_audiencia, null);

      -- Última sección: si ya tiene módulos, el ETV va al final de ella; si no, en una sección nueva al final.
      select s.id into v_seccion from public.secciones s
      where s.programa_id = v_programa
        and s.orden = (select max(x.orden) from public.secciones x where x.programa_id = v_programa)
        and exists (select 1 from public.actividades a where a.seccion_id = s.id and a.tipo = 'modulo');
      if v_seccion is null then
        insert into public.secciones (programa_id, nombre, descripcion, orden)
        select v_programa, 'Capacitaciones', 'Video y evaluación de cada capacitación. La asistencia se registra sola.',
               coalesce(max(s.orden), 0) + 1
        from public.secciones s where s.programa_id = v_programa
        returning id into v_seccion;
      end if;

      insert into public.actividades (seccion_id, titulo, descripcion, tipo, orden, obligatoria, curso_id, config)
      select v_seccion, c_titulo, c_descripcion, 'modulo', coalesce(max(a.orden), 0) + 1, true, v_curso,
             jsonb_build_object('evaluacion', true, 'peligros', false)
      from public.actividades a where a.seccion_id = v_seccion;

      perform public.contenido_publicar_programa(v_programa, null);
    end loop;
  end loop;
end;
$$;

-- ── Videos de Stream de los módulos (migraciones 0020 y 0027; mismo bloque) ──────────────────────────────────
-- En una base nueva la 0020 y la 0027 corren antes que este seed (sin empresas ni cursos), así que se repite aquí:
-- cada curso de módulo de los programas publicados queda con su Video ID de Stream. Idempotente.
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

-- ── Administrador de prueba ──────────────────────────────────────────────────────────────────────────────────
-- No va aquí (el correo no se versiona): `pnpm admin:crear` lo toma de ADMIN_SEED_EMAIL en backend/.dev.vars.

-- Cursos sin evaluación propia (socializaciones de solo video): también tienen su versión 1 publicada (0016),
-- vacía, para que el gestor de contenido pueda editarla.
insert into public.evaluacion_versiones (curso_id, version, estado, preguntas_por_intento, nota_minima, max_intentos,
                                         publicado_at)
select c.id, 1, 'publicado', 10, 8, 3, now()
from public.cursos c
where not exists (select 1 from public.evaluacion_versiones v where v.curso_id = c.id);

-- ── Empresas de origen (migración 0034; mismo bloque) ────────────────────────────────────────────────────────
-- En una base nueva la 0034 corre antes que este seed (sin empresas), así que se repite aquí. Idempotente.
insert into public.empresas_origen (empresa_id, nombre, orden)
select e.id, x.nombre, x.orden::integer
from public.empresas e
cross join unnest(array[
  'Volador Colombia S.A.S.', 'A Tiempo Servicios Temporales', 'Proyectamos', 'Kluane', 'Volar',
  'Contratista independiente', 'Consultor', 'Visitante'
]) with ordinality as x (nombre, orden)
where e.codigo_acceso = 'VOLADOR'
on conflict do nothing;

reset volador.carga_inicial;
