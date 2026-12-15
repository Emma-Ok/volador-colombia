import type { FormularioAsistencia } from '../formulario.ts';
import { precargados, pregunta, siNo } from './campos.ts';

/** Calificación informativa: fallar avisa a SST para reforzar, pero no deja el módulo pendiente. */
export const actosCondiciones: FormularioAsistencia = {
  titulo: 'Registro de asistencia: socialización del reporte de actos y condiciones inseguras',
  descripcion: 'Promoviendo la cultura de reporte y la prevención. Identifica, reporta y contribuye a un ambiente de trabajo seguro.',
  campos: [
    ...precargados('nombre', 'cargo', 'empresa'),
    { id: 'fecha', tipo: 'fecha', etiqueta: 'Fecha de la socialización', valorPorDefecto: 'hoy', obligatorio: true },
    siNo('video', '¿Participó en la socialización a través del video informativo?', { opciones: ['Sí', 'No'], alertaSi: ['No'] }),
    siNo('conoce_qr', '¿Conoce el código QR y el enlace para realizar reportes?', { opciones: ['Sí', 'No'], alertaSi: ['No'] }),
    siNo('comprension', '¿Comprendió cuándo y cómo reportar un acto o condición insegura?', {
      opciones: ['Sí', 'No', 'Parcialmente'],
      alertaSi: ['No', 'Parcialmente'],
    }),
    pregunta('diferencia', '¿Cuál es la diferencia entre un acto inseguro y una condición insegura?', 1, {
      opciones: [
        'Un acto inseguro es una acción realizada por una persona que puede generar un incidente o accidente, mientras que una condición insegura corresponde a una situación o estado físico del lugar, equipo o ambiente que puede ocasionar daño.',
        'Un acto inseguro corresponde únicamente a daños ambientales y una condición insegura es cualquier lesión sufrida por un trabajador.',
        'Los actos inseguros y las condiciones inseguras son lo mismo y se reportan de manera diferente.',
      ],
      correcta: 1,
    }),
    pregunta('ejemplo', '¿Cuál de las siguientes opciones contiene un acto inseguro y una condición insegura, respectivamente?', 1, {
      opciones: [
        'No usar gafas de seguridad – Cable eléctrico expuesto.',
        'Sendero resbaladizo – Iluminación deficiente.',
        'No usar casco – Utilizar el celular ejecutando la actividad.',
      ],
      correcta: 1,
    }),
  ],
  calificacion: { notaMinima: 0, bloqueante: false },
  mostrarReportes: true,
};
