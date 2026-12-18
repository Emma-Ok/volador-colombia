import type { FormularioAsistencia } from '../formulario.ts';
import { precargados, pregunta } from './campos.ts';

/**
 * Módulo "Socialización de peligros y controles". Es la única calificación del módulo: no usa el motor de evaluaciones
 * (`config.evaluacion: false`; su versión de evaluación no tiene preguntas). Aprueba con 80 y bloquea: quien no aprueba
 * repite el formulario. Los puntos no son iguales (14 o 15) para que las 7 preguntas sumen 100.
 */
export const peligrosControles: FormularioAsistencia = {
  titulo: 'Evaluación de socialización de peligros y controles',
  subtitulo: 'Volador Colombia S.A.S. – Proyecto {proyecto}',
  descripcion:
    'Este formulario tiene como finalidad verificar la comprensión de los aspectos básicos de seguridad que debe cumplir durante su permanencia en el Proyecto {proyecto}. Seleccione la respuesta que considere correcta.',
  campos: [
    ...precargados('nombre', 'documento'),
    pregunta('p1', '¿Qué debe hacer si el Sistema de Alerta de Tormentas informa una alerta por actividad eléctrica?', 14, {
      opciones: [
        'Continuar el recorrido hasta terminar la actividad.',
        'Buscar refugio por cuenta propia.',
        'Suspender la actividad y seguir las instrucciones del personal de Volador Colombia.',
      ],
      correcta: 3,
    }),
    pregunta('p2', 'Antes de ingresar al Proyecto {proyecto}, usted debe informar:', 15, {
      opciones: [
        'Únicamente su nombre.',
        'Sus condiciones de salud, alergias, contacto de emergencia y EPS, ARL o póliza de asistencia médica.',
        'Solamente la empresa que visita.',
      ],
      correcta: 2,
    }),
    pregunta('p3', 'En caso de sufrir una mordedura, picadura o presentar un malestar durante la visita, usted debe:', 14, {
      opciones: [
        'Esperar a que finalice el recorrido.',
        'Automedicarse.',
        'Informar inmediatamente al personal que lo acompaña para activar la atención de emergencia.',
      ],
      correcta: 3,
    }),
    pregunta('p4', 'Si observa una condición insegura durante el recorrido, usted debe:', 14, {
      opciones: ['Ignorarla.', 'Corregirla por su cuenta.', 'Reportarla inmediatamente al personal de Volador Colombia que lo acompaña.'],
      correcta: 3,
    }),
    pregunta('p5', 'Durante el recorrido por el proyecto usted debe:', 15, {
      opciones: [
        'Caminar libremente por cualquier área.',
        'Operar equipos si recibe autorización verbal.',
        'Permanecer acompañado por el responsable de la visita y respetar las áreas autorizadas.',
      ],
      correcta: 3,
    }),
    pregunta('p6', 'Si durante el recorrido observa una serpiente u otro animal silvestre, usted debe:', 14, {
      opciones: [
        'Intentar retirarlo del área.',
        'Tomarle una fotografía y acercarse.',
        'Mantener la distancia e informar inmediatamente al personal que lo acompaña.',
      ],
      correcta: 3,
    }),
    pregunta(
      'p7',
      '¿Cuál de los siguientes elementos de protección personal es obligatorio durante el recorrido, según el área visitada?',
      14,
      {
        opciones: [
          'Gorra.',
          'Zapatos deportivos.',
          'Los elementos de protección personal definidos por Volador Colombia para la actividad (casco, botas, gafas, chaleco, entre otros).',
        ],
        correcta: 3,
      },
    ),
  ],
  calificacion: { notaMinima: 80, bloqueante: true },
};
