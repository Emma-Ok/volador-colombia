-- 0039 · Formularios de "Socialización de peligros y controles" y de actos y condiciones inseguras, en BORRADOR.
--
-- Mismo patrón de la 0035 (ver su encabezado): abre o reutiliza el borrador del programa de trabajadores
-- (`contenido_borrador_programa`) y le pone el formulario al módulo de ese nombre. No publica nada: lo publica el admin
-- desde Contenido → Programas; lo publicado y quien ya empezó no cambian.
--   - "Socialización de peligros y controles" → evaluación de 7 preguntas (puntos 14/15, suman 100; aprueba con 80 y
--     bloquea). Es su única calificación: el módulo no usa el motor de evaluaciones (`config.evaluacion` = false; su
--     versión de evaluación publicada no tiene preguntas).
--   - "Reporte de actos y condiciones inseguras" → solo si ese módulo ya existe publicado. Hoy no existe (falta su video
--     de Stream), así que se omite con un aviso; al crearlo y publicarlo, aplicar esta misma migración no lo carga:
--     se pega desde `shared/src/asistencia/plantillas/actosCondiciones.ts` en el editor del módulo.
--
-- Solo la empresa VOLADOR. Idempotente: no hace nada si el borrador o lo publicado ya tienen el formulario (por su
-- título), ni reemplaza otro que el módulo tenga en el borrador. Los JSON son los de `shared/src/asistencia/plantillas`
-- (una prueba del backend los compara). Sin cambios de esquema ni de privilegios.

do $$
declare
  c_peligros constant jsonb := $form${
    "titulo": "Evaluación de socialización de peligros y controles",
    "subtitulo": "Volador Colombia S.A.S. – Proyecto {proyecto}",
    "descripcion": "Este formulario tiene como finalidad verificar la comprensión de los aspectos básicos de seguridad que debe cumplir durante su permanencia en el Proyecto {proyecto}. Seleccione la respuesta que considere correcta.",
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
        "id": "p1",
        "tipo": "opcion_unica",
        "etiqueta": "¿Qué debe hacer si el Sistema de Alerta de Tormentas informa una alerta por actividad eléctrica?",
        "opciones": [
          "Continuar el recorrido hasta terminar la actividad.",
          "Buscar refugio por cuenta propia.",
          "Suspender la actividad y seguir las instrucciones del personal de Volador Colombia."
        ],
        "correcta": "Suspender la actividad y seguir las instrucciones del personal de Volador Colombia.",
        "puntos": 14,
        "obligatorio": true
      },
      {
        "id": "p2",
        "tipo": "opcion_unica",
        "etiqueta": "Antes de ingresar al Proyecto {proyecto}, usted debe informar:",
        "opciones": [
          "Únicamente su nombre.",
          "Sus condiciones de salud, alergias, contacto de emergencia y EPS, ARL o póliza de asistencia médica.",
          "Solamente la empresa que visita."
        ],
        "correcta": "Sus condiciones de salud, alergias, contacto de emergencia y EPS, ARL o póliza de asistencia médica.",
        "puntos": 15,
        "obligatorio": true
      },
      {
        "id": "p3",
        "tipo": "opcion_unica",
        "etiqueta": "En caso de sufrir una mordedura, picadura o presentar un malestar durante la visita, usted debe:",
        "opciones": [
          "Esperar a que finalice el recorrido.",
          "Automedicarse.",
          "Informar inmediatamente al personal que lo acompaña para activar la atención de emergencia."
        ],
        "correcta": "Informar inmediatamente al personal que lo acompaña para activar la atención de emergencia.",
        "puntos": 14,
        "obligatorio": true
      },
      {
        "id": "p4",
        "tipo": "opcion_unica",
        "etiqueta": "Si observa una condición insegura durante el recorrido, usted debe:",
        "opciones": [
          "Ignorarla.",
          "Corregirla por su cuenta.",
          "Reportarla inmediatamente al personal de Volador Colombia que lo acompaña."
        ],
        "correcta": "Reportarla inmediatamente al personal de Volador Colombia que lo acompaña.",
        "puntos": 14,
        "obligatorio": true
      },
      {
        "id": "p5",
        "tipo": "opcion_unica",
        "etiqueta": "Durante el recorrido por el proyecto usted debe:",
        "opciones": [
          "Caminar libremente por cualquier área.",
          "Operar equipos si recibe autorización verbal.",
          "Permanecer acompañado por el responsable de la visita y respetar las áreas autorizadas."
        ],
        "correcta": "Permanecer acompañado por el responsable de la visita y respetar las áreas autorizadas.",
        "puntos": 15,
        "obligatorio": true
      },
      {
        "id": "p6",
        "tipo": "opcion_unica",
        "etiqueta": "Si durante el recorrido observa una serpiente u otro animal silvestre, usted debe:",
        "opciones": [
          "Intentar retirarlo del área.",
          "Tomarle una fotografía y acercarse.",
          "Mantener la distancia e informar inmediatamente al personal que lo acompaña."
        ],
        "correcta": "Mantener la distancia e informar inmediatamente al personal que lo acompaña.",
        "puntos": 14,
        "obligatorio": true
      },
      {
        "id": "p7",
        "tipo": "opcion_unica",
        "etiqueta": "¿Cuál de los siguientes elementos de protección personal es obligatorio durante el recorrido, según el área visitada?",
        "opciones": [
          "Gorra.",
          "Zapatos deportivos.",
          "Los elementos de protección personal definidos por Volador Colombia para la actividad (casco, botas, gafas, chaleco, entre otros)."
        ],
        "correcta": "Los elementos de protección personal definidos por Volador Colombia para la actividad (casco, botas, gafas, chaleco, entre otros).",
        "puntos": 14,
        "obligatorio": true
      }
    ],
    "calificacion": {
      "notaMinima": 80,
      "bloqueante": true
    }
  }$form$;
  c_actos constant jsonb := $form${
    "titulo": "Registro de asistencia: socialización del reporte de actos y condiciones inseguras",
    "descripcion": "Promoviendo la cultura de reporte y la prevención. Identifica, reporta y contribuye a un ambiente de trabajo seguro.",
    "campos": [
      {
        "id": "nombre",
        "tipo": "precargado",
        "campo": "nombre",
        "etiqueta": "Nombre completo",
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
        "id": "fecha",
        "tipo": "fecha",
        "etiqueta": "Fecha de la socialización",
        "valorPorDefecto": "hoy",
        "obligatorio": true
      },
      {
        "id": "video",
        "tipo": "si_no",
        "etiqueta": "¿Participó en la socialización a través del video informativo?",
        "obligatorio": true,
        "bloqueaSi": [],
        "opciones": [
          "Sí",
          "No"
        ],
        "alertaSi": [
          "No"
        ]
      },
      {
        "id": "conoce_qr",
        "tipo": "si_no",
        "etiqueta": "¿Conoce el código QR y el enlace para realizar reportes?",
        "obligatorio": true,
        "bloqueaSi": [],
        "opciones": [
          "Sí",
          "No"
        ],
        "alertaSi": [
          "No"
        ]
      },
      {
        "id": "comprension",
        "tipo": "si_no",
        "etiqueta": "¿Comprendió cuándo y cómo reportar un acto o condición insegura?",
        "obligatorio": true,
        "bloqueaSi": [],
        "opciones": [
          "Sí",
          "No",
          "Parcialmente"
        ],
        "alertaSi": [
          "No",
          "Parcialmente"
        ]
      },
      {
        "id": "diferencia",
        "tipo": "opcion_unica",
        "etiqueta": "¿Cuál es la diferencia entre un acto inseguro y una condición insegura?",
        "opciones": [
          "Un acto inseguro es una acción realizada por una persona que puede generar un incidente o accidente, mientras que una condición insegura corresponde a una situación o estado físico del lugar, equipo o ambiente que puede ocasionar daño.",
          "Un acto inseguro corresponde únicamente a daños ambientales y una condición insegura es cualquier lesión sufrida por un trabajador.",
          "Los actos inseguros y las condiciones inseguras son lo mismo y se reportan de manera diferente."
        ],
        "correcta": "Un acto inseguro es una acción realizada por una persona que puede generar un incidente o accidente, mientras que una condición insegura corresponde a una situación o estado físico del lugar, equipo o ambiente que puede ocasionar daño.",
        "puntos": 1,
        "obligatorio": true
      },
      {
        "id": "ejemplo",
        "tipo": "opcion_unica",
        "etiqueta": "¿Cuál de las siguientes opciones contiene un acto inseguro y una condición insegura, respectivamente?",
        "opciones": [
          "No usar gafas de seguridad – Cable eléctrico expuesto.",
          "Sendero resbaladizo – Iluminación deficiente.",
          "No usar casco – Utilizar el celular ejecutando la actividad."
        ],
        "correcta": "No usar gafas de seguridad – Cable eléctrico expuesto.",
        "puntos": 1,
        "obligatorio": true
      }
    ],
    "calificacion": {
      "notaMinima": 0,
      "bloqueante": false
    },
    "mostrarReportes": true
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
      ('Socialización de peligros y controles', c_peligros),
      ('Reporte de actos y condiciones inseguras', c_actos)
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
      raise notice '0039: no hay un módulo publicado «%»; su formulario no se carga', r.modulo;
      continue;
    end if;

    v_borrador := public.contenido_borrador_programa(v_empresa, 'trabajador', null);
    select a.id, a.formulario_asistencia into v_actividad, v_actual
    from public.actividades a
    join public.secciones s on s.id = a.seccion_id
    where s.programa_id = v_borrador and a.tipo = 'modulo' and a.titulo = r.modulo
    limit 1;
    if v_actividad is null or v_actual is not null then
      raise notice '0039: el módulo «%» no está en el borrador o ya tiene otro formulario; no se toca', r.modulo;
      continue;
    end if;
    perform public.contenido_formulario_asistencia(v_actividad, r.formulario);
  end loop;
end $$;
