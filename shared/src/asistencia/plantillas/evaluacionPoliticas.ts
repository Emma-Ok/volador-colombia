import type { FormularioAsistencia } from '../formulario.ts';
import { precargados, pregunta } from './campos.ts';

/**
 * Módulo "Socialización de políticas". Es la única calificación del módulo: no usa el motor de evaluaciones
 * (`config.evaluacion: false`). Si algún día se activa, estas preguntas deben salir de aquí.
 */
export const evaluacionPoliticas: FormularioAsistencia = {
  titulo: 'Evaluación de socialización de las Políticas y Objetivos del SG-SST',
  campos: [
    ...precargados('nombre', 'documento', 'cargo', 'empresa'),
    pregunta('p1', '¿Cuál es el principal compromiso de la Política de Seguridad y Salud en el Trabajo?', 10, {
      opciones: [
        'Incrementar la productividad.',
        'Proteger la vida, la salud y el bienestar de los trabajadores.',
        'Reducir los costos operacionales.',
      ],
      correcta: 2,
    }),
    pregunta('p2', 'La seguridad y salud en el trabajo es responsabilidad de:', 10, {
      opciones: ['Solo del área de SST.', 'Solo de los supervisores.', 'Todos los trabajadores, contratistas y líderes.'],
      correcta: 3,
    }),
    pregunta('p3', 'Según la Política de Alcohol y Sustancias Psicoactivas, está prohibido:', 10, {
      opciones: [
        'Consumir bebidas energéticas.',
        'Presentarse a trabajar bajo efectos del alcohol o sustancias psicoactivas.',
        'Tomar medicamentos formulados.',
      ],
      correcta: 2,
    }),
    pregunta('p4', 'Si un medicamento formulado puede afectar sus capacidades físicas o mentales, el trabajador debe:', 10, {
      opciones: ['Guardar silencio.', 'Suspender el medicamento.', 'Informar al responsable del SG-SST.'],
      correcta: 3,
    }),
    pregunta('p5', 'Los Elementos de Protección Personal (EPP) deben:', 10, {
      opciones: [
        'Utilizarse solo cuando haya supervisión.',
        'Compartirse con otros compañeros.',
        'Utilizarse permanentemente y mantenerse en buen estado.',
      ],
      correcta: 3,
    }),
    pregunta('p6', 'Si un trabajador no cuenta con los EPP requeridos, debe:', 10, {
      opciones: ['Continuar la actividad.', 'Pedir prestados los EPP.', 'Abstenerse de ejecutar la actividad y reportar la situación.'],
      correcta: 3,
    }),
    pregunta(
      'p7',
      'Según la Política de Convivencia Laboral y Prevención de Violencias en el Trabajo, Volador Colombia S.A.S. promueve:',
      10,
      {
        opciones: [
          'La competencia entre trabajadores.',
          'Ambientes laborales respetuosos, seguros e inclusivos, libres de acoso, discriminación y violencia.',
          'Las diferencias personales como mecanismo de solución de conflictos.',
        ],
        correcta: 2,
      },
    ),
    pregunta('p8', 'Uno de los objetivos del SG-SST es:', 10, {
      opciones: ['Incrementar los incidentes.', 'Aumentar las horas de trabajo.', 'Prevenir accidentes y enfermedades laborales.'],
      correcta: 3,
    }),
    pregunta('p9', 'Una forma de fortalecer la cultura de seguridad es:', 10, {
      opciones: [
        'Esperar a que ocurra un accidente.',
        'Reportar únicamente los accidentes graves.',
        'Reportar actos y condiciones inseguras y participar en las actividades del SG-SST.',
      ],
      correcta: 3,
    }),
    pregunta('p10', '¿Cuál es uno de los compromisos de Volador Colombia S.A.S. establecidos en la Política de SST?', 10, {
      opciones: [
        'Eliminar las inspecciones de seguridad.',
        'Garantizar los recursos necesarios para el cumplimiento del SG-SST.',
        'Delegar la seguridad únicamente al COPASST.',
      ],
      correcta: 2,
    }),
    {
      id: 'declaracion',
      tipo: 'aceptacion',
      etiqueta: 'Declaración',
      texto:
        'Declaro que participé en la socialización de las Políticas y Objetivos del Sistema de Gestión de Seguridad y Salud en el Trabajo de Volador Colombia S.A.S., comprendí la información suministrada y me comprometo a dar cumplimiento a los lineamientos establecidos.',
      obligatorio: true,
    },
  ],
  calificacion: { notaMinima: 80, bloqueante: true },
};
