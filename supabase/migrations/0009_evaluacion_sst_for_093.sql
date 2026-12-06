-- 0009 · Evaluación real (SST-FOR-093): tipos de pregunta, orden fijo y respuestas con detalle.
--
-- Tipos (`preguntas.tipo`):
--   unica           una opción; correcta si es la que tiene `es_correcta`.
--   multiple_exacta varias opciones; correcta si el conjunto marcado es EXACTAMENTE el de `es_correcta`.
--   multiple_n      elegir `seleccionar` opciones; correcta si todas las marcadas son válidas (`es_correcta`).
--   grupos          `grupos` = [{id, titulo, seleccionar}]; cada opción lleva su `grupo`; correcta si en cada grupo
--                   marca `seleccionar` opciones válidas de ese grupo (p. ej. 1 del trabajador + 1 del empleador).
--   abierta         texto libre; nunca se califica sola (`califica = false`).
-- `califica = false` (abierta y, p. ej., el EPP que depende del cargo): se guarda y se muestra, pero no cuenta en la
-- nota automática; queda para revisión del responsable SST en el panel.
-- `cursos.orden_fijo`: las preguntas salen en su `orden` (no al azar). Las opciones se barajan siempre, salvo las
-- `fija` ("Todas las anteriores", "No aplica"), que quedan al final.
-- `respuestas.detalle` = {opcionIds, texto}; `respuestas.correcta` = resultado (null si no se califica).
--
-- Seguridad igual que 0001–0008: RLS sin políticas, privilegios solo para service_role. `es_correcta` nunca sale
-- del backend.

alter table public.cursos add column orden_fijo boolean not null default false;

alter table public.preguntas
  add column tipo        text not null default 'unica'
    check (tipo in ('unica', 'multiple_exacta', 'multiple_n', 'grupos', 'abierta')),
  add column ayuda       text check (char_length(ayuda) <= 600),
  add column seleccionar integer check (seleccionar > 0),
  add column grupos      jsonb check (grupos is null or jsonb_typeof(grupos) = 'array'),
  add column califica    boolean not null default true,
  -- Preguntas de ejemplo (seed de dev): se distinguen de las reales del responsable SST.
  add column es_prueba   boolean not null default false,
  add constraint preguntas_seleccionar_solo_multiple_n check ((tipo = 'multiple_n') = (seleccionar is not null)),
  add constraint preguntas_grupos_solo_grupos check ((tipo = 'grupos') = (grupos is not null)),
  add constraint preguntas_abierta_no_califica check (tipo <> 'abierta' or not califica);

-- Varias correctas por pregunta (multiple_*, grupos): la regla "una sola" de `unica` la valida el backend.
drop index public.opciones_una_correcta_idx;
alter table public.opciones
  add column grupo text check (char_length(grupo) <= 40),
  add column orden integer,
  -- Queda al final aunque se barajen las demás.
  add column fija  boolean not null default false;

alter table public.respuestas
  alter column opcion_id drop not null,
  add column detalle  jsonb check (detalle is null or jsonb_typeof(detalle) = 'object'),
  add column correcta boolean,
  add constraint respuestas_con_respuesta check (opcion_id is not null or detalle is not null);

-- Las preguntas que ya existían son las de ejemplo del seed de dev.
update public.preguntas set es_prueba = true;

-- ── Las 12 preguntas del SST-FOR-093 en el curso de inducción de VOLADOR (dev; seed.sql repite el bloque) ────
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

-- ── Seguridad (igual que 0001–0008) ──────────────────────────────────────────────────────────────────────────
revoke truncate, references, trigger on all tables in schema public from service_role;
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
