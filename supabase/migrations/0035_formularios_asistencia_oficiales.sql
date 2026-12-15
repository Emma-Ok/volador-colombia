-- 0035 · Formularios oficiales de asistencia de la responsable SST, en un BORRADOR del programa de trabajadores.
--
-- Deja cargados (sin publicar) los formularios que SST tenía en Google Forms:
--   - "Inducción y reinducción SG-SST"  → asistencia a la inducción general.
--   - "Socialización de políticas"      → evaluación de políticas y objetivos (10 preguntas, aprueba con 80). Este
--     módulo no usa el motor de evaluaciones (`config.evaluacion` = false): el formulario es su única calificación.
-- El de actos y condiciones inseguras no se carga: hoy no hay un módulo para él. Su plantilla está en
-- `shared/src/asistencia/plantillas/actosCondiciones.ts`.
--
-- El programa se versiona completo: los dos formularios quedan en un mismo borrador, copia de lo publicado
-- (`contenido_borrador_programa`), o en el que ya esté abierto, sin tocar sus demás cambios. Lo publicado no cambia;
-- lo publica el admin desde Contenido → Programas y quien ya empezó termina con su versión.
--
-- Solo la empresa VOLADOR (los textos la nombran). Idempotente: no hace nada si el borrador o lo publicado ya tienen
-- el formulario (por su título), ni reemplaza otro que el módulo tenga en el borrador. Los JSON son los de
-- `shared/src/asistencia/plantillas` (una prueba del backend los compara). Las respuestas correctas solo las lee el
-- backend. Sin un admin no hay fila en `audit_log`: queda en el historial de migraciones. Sin cambios de esquema ni
-- de privilegios.

do $$
declare
  c_induccion constant jsonb := $form${
    "titulo": "Asistencia a la inducción general del SG-SST",
    "campos": [
      {
        "id": "nombre",
        "tipo": "precargado",
        "campo": "nombre",
        "etiqueta": "Nombre completo",
        "obligatorio": true
      },
      {
        "id": "documento",
        "tipo": "precargado",
        "campo": "documento",
        "etiqueta": "Documento de identidad",
        "obligatorio": true
      },
      {
        "id": "empresa",
        "tipo": "precargado",
        "campo": "empresa",
        "etiqueta": "Empresa",
        "obligatorio": true
      },
      {
        "id": "cargo",
        "tipo": "precargado",
        "campo": "cargo",
        "etiqueta": "Cargo",
        "obligatorio": true
      },
      {
        "id": "correo",
        "tipo": "precargado",
        "campo": "correo",
        "etiqueta": "Correo electrónico",
        "obligatorio": true
      },
      {
        "id": "fecha_induccion",
        "tipo": "fecha",
        "etiqueta": "Fecha de la inducción",
        "valorPorDefecto": "hoy",
        "obligatorio": true
      },
      {
        "id": "modalidad",
        "tipo": "opcion_unica",
        "etiqueta": "Modalidad de la inducción",
        "opciones": [
          "Presencial",
          "Virtual"
        ],
        "valorPorDefecto": "Virtual",
        "obligatorio": true
      },
      {
        "id": "temas",
        "tipo": "casillas",
        "etiqueta": "Temas recibidos",
        "ayuda": "Marca cada tema que viste en la inducción.",
        "opciones": [
          "Políticas del SG-SST",
          "Riesgos del proyecto",
          "Matriz de peligros",
          "Reporte de condiciones de salud",
          "Reporte de actos y condiciones inseguras",
          "Seguridad física"
        ],
        "todasObligatorias": true,
        "obligatorio": true
      },
      {
        "id": "declaraciones",
        "tipo": "casillas",
        "etiqueta": "Declaraciones",
        "opciones": [
          "Participé en la inducción.",
          "Me comprometo a cumplir las normas de SST.",
          "Reportaré actos y condiciones inseguras.",
          "Reportaré cualquier condición de salud que pueda afectar mi aptitud para el trabajo."
        ],
        "todasObligatorias": true,
        "obligatorio": true
      },
      {
        "id": "confirmacion",
        "tipo": "si_no",
        "etiqueta": "¿Confirma que recibió la inducción y socialización de Seguridad y Salud en el Trabajo correspondiente al proyecto {proyecto} y que comprendió la información suministrada?",
        "obligatorio": true,
        "bloqueaSi": [
          "No"
        ],
        "opciones": [
          "Sí",
          "No"
        ],
        "alertaSi": [
          "No"
        ]
      }
    ],
    "calificacion": null
  }$form$;
  c_politicas constant jsonb := $form${
    "titulo": "Evaluación de socialización de las Políticas y Objetivos del SG-SST",
    "campos": [
      {
        "id": "nombre",
        "tipo": "precargado",
        "campo": "nombre",
        "etiqueta": "Nombre completo",
        "obligatorio": true
      },
      {
        "id": "documento",
        "tipo": "precargado",
        "campo": "documento",
        "etiqueta": "Documento de identidad",
        "obligatorio": true
      },
      {
        "id": "cargo",
        "tipo": "precargado",
        "campo": "cargo",
        "etiqueta": "Cargo",
        "obligatorio": true
      },
      {
        "id": "empresa",
        "tipo": "precargado",
        "campo": "empresa",
        "etiqueta": "Empresa",
        "obligatorio": true
      },
      {
        "id": "p1",
        "tipo": "opcion_unica",
        "etiqueta": "¿Cuál es el principal compromiso de la Política de Seguridad y Salud en el Trabajo?",
        "opciones": [
          "Incrementar la productividad.",
          "Proteger la vida, la salud y el bienestar de los trabajadores.",
          "Reducir los costos operacionales."
        ],
        "correcta": "Proteger la vida, la salud y el bienestar de los trabajadores.",
        "puntos": 10,
        "obligatorio": true
      },
      {
        "id": "p2",
        "tipo": "opcion_unica",
        "etiqueta": "La seguridad y salud en el trabajo es responsabilidad de:",
        "opciones": [
          "Solo del área de SST.",
          "Solo de los supervisores.",
          "Todos los trabajadores, contratistas y líderes."
        ],
        "correcta": "Todos los trabajadores, contratistas y líderes.",
        "puntos": 10,
        "obligatorio": true
      },
      {
        "id": "p3",
        "tipo": "opcion_unica",
        "etiqueta": "Según la Política de Alcohol y Sustancias Psicoactivas, está prohibido:",
        "opciones": [
          "Consumir bebidas energéticas.",
          "Presentarse a trabajar bajo efectos del alcohol o sustancias psicoactivas.",
          "Tomar medicamentos formulados."
        ],
        "correcta": "Presentarse a trabajar bajo efectos del alcohol o sustancias psicoactivas.",
        "puntos": 10,
        "obligatorio": true
      },
      {
        "id": "p4",
        "tipo": "opcion_unica",
        "etiqueta": "Si un medicamento formulado puede afectar sus capacidades físicas o mentales, el trabajador debe:",
        "opciones": [
          "Guardar silencio.",
          "Suspender el medicamento.",
          "Informar al responsable del SG-SST."
        ],
        "correcta": "Informar al responsable del SG-SST.",
        "puntos": 10,
        "obligatorio": true
      },
      {
        "id": "p5",
        "tipo": "opcion_unica",
        "etiqueta": "Los Elementos de Protección Personal (EPP) deben:",
        "opciones": [
          "Utilizarse solo cuando haya supervisión.",
          "Compartirse con otros compañeros.",
          "Utilizarse permanentemente y mantenerse en buen estado."
        ],
        "correcta": "Utilizarse permanentemente y mantenerse en buen estado.",
        "puntos": 10,
        "obligatorio": true
      },
      {
        "id": "p6",
        "tipo": "opcion_unica",
        "etiqueta": "Si un trabajador no cuenta con los EPP requeridos, debe:",
        "opciones": [
          "Continuar la actividad.",
          "Pedir prestados los EPP.",
          "Abstenerse de ejecutar la actividad y reportar la situación."
        ],
        "correcta": "Abstenerse de ejecutar la actividad y reportar la situación.",
        "puntos": 10,
        "obligatorio": true
      },
      {
        "id": "p7",
        "tipo": "opcion_unica",
        "etiqueta": "Según la Política de Convivencia Laboral y Prevención de Violencias en el Trabajo, Volador Colombia S.A.S. promueve:",
        "opciones": [
          "La competencia entre trabajadores.",
          "Ambientes laborales respetuosos, seguros e inclusivos, libres de acoso, discriminación y violencia.",
          "Las diferencias personales como mecanismo de solución de conflictos."
        ],
        "correcta": "Ambientes laborales respetuosos, seguros e inclusivos, libres de acoso, discriminación y violencia.",
        "puntos": 10,
        "obligatorio": true
      },
      {
        "id": "p8",
        "tipo": "opcion_unica",
        "etiqueta": "Uno de los objetivos del SG-SST es:",
        "opciones": [
          "Incrementar los incidentes.",
          "Aumentar las horas de trabajo.",
          "Prevenir accidentes y enfermedades laborales."
        ],
        "correcta": "Prevenir accidentes y enfermedades laborales.",
        "puntos": 10,
        "obligatorio": true
      },
      {
        "id": "p9",
        "tipo": "opcion_unica",
        "etiqueta": "Una forma de fortalecer la cultura de seguridad es:",
        "opciones": [
          "Esperar a que ocurra un accidente.",
          "Reportar únicamente los accidentes graves.",
          "Reportar actos y condiciones inseguras y participar en las actividades del SG-SST."
        ],
        "correcta": "Reportar actos y condiciones inseguras y participar en las actividades del SG-SST.",
        "puntos": 10,
        "obligatorio": true
      },
      {
        "id": "p10",
        "tipo": "opcion_unica",
        "etiqueta": "¿Cuál es uno de los compromisos de Volador Colombia S.A.S. establecidos en la Política de SST?",
        "opciones": [
          "Eliminar las inspecciones de seguridad.",
          "Garantizar los recursos necesarios para el cumplimiento del SG-SST.",
          "Delegar la seguridad únicamente al COPASST."
        ],
        "correcta": "Garantizar los recursos necesarios para el cumplimiento del SG-SST.",
        "puntos": 10,
        "obligatorio": true
      },
      {
        "id": "declaracion",
        "tipo": "aceptacion",
        "etiqueta": "Declaración",
        "texto": "Declaro que participé en la socialización de las Políticas y Objetivos del Sistema de Gestión de Seguridad y Salud en el Trabajo de Volador Colombia S.A.S., comprendí la información suministrada y me comprometo a dar cumplimiento a los lineamientos establecidos.",
        "obligatorio": true
      }
    ],
    "calificacion": {
      "notaMinima": 80,
      "bloqueante": true
    }
  }$form$;
  v_empresa   uuid;
  v_borrador  uuid;
  v_actividad uuid;
  v_actual    jsonb;
  r           record;
begin
  select id into v_empresa from public.empresas where codigo_acceso = 'VOLADOR';
  if v_empresa is null then return; end if;

  for r in
    select * from (values
      ('Inducción y reinducción SG-SST', c_induccion),
      ('Socialización de políticas', c_politicas)
    ) as x (modulo, formulario)
  loop
    -- Ya está en el borrador o en lo publicado.
    continue when exists (
      select 1
      from public.actividades a
      join public.secciones s on s.id = a.seccion_id
      join public.programas p on p.id = s.programa_id
      where p.empresa_id = v_empresa and p.audiencia = 'trabajador' and p.estado in ('borrador', 'publicado')
        and a.formulario_asistencia ->> 'titulo' = r.formulario ->> 'titulo'
    );
    -- Sin el módulo en lo publicado no se abre un borrador para nada.
    if not exists (
      select 1
      from public.actividades a
      join public.secciones s on s.id = a.seccion_id
      join public.programas p on p.id = s.programa_id
      where p.empresa_id = v_empresa and p.audiencia = 'trabajador' and p.estado = 'publicado'
        and a.tipo = 'modulo' and a.titulo = r.modulo
    ) then
      raise notice '0035: no hay un módulo publicado «%»; su formulario no se carga', r.modulo;
      continue;
    end if;

    v_borrador := public.contenido_borrador_programa(v_empresa, 'trabajador', null);
    select a.id, a.formulario_asistencia into v_actividad, v_actual
    from public.actividades a
    join public.secciones s on s.id = a.seccion_id
    where s.programa_id = v_borrador and a.tipo = 'modulo' and a.titulo = r.modulo
    limit 1;
    if v_actividad is null or v_actual is not null then
      raise notice '0035: el módulo «%» no está en el borrador o ya tiene otro formulario; no se toca', r.modulo;
      continue;
    end if;
    perform public.contenido_formulario_asistencia(v_actividad, r.formulario);
  end loop;
end $$;
