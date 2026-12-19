import type { InduccionResumen } from '@volador/shared';

/** Textos de la «Inducción general» dentro del recorrido (sidebar y página `/sst/induccion` · `/contratistas/induccion`). */
export const induccionGeneralTexts = {
  seccion: 'Inducción general',
  item: 'Inducción general',
  /** Estado bajo el ítem del sidebar. */
  estados: {
    pendiente: 'Pendiente',
    video: 'Video {porcentaje} %',
    evaluacion: 'Evaluación',
    peligros: 'Identificación de peligros',
    completada: 'Certificado {codigo}',
  } satisfies Record<InduccionResumen['paso'], string>,
  /** Estado para lectores de pantalla. */
  estadoAria: { completada: 'Completada', en_progreso: 'En progreso', pendiente: 'Pendiente' },
  encabezado: 'Módulo',
  certificado: {
    pendienteTitulo: 'Tu certificado se está generando',
    pendienteMensaje: 'Recarga la página en unos segundos para verlo.',
    verificar: 'Verificar el certificado',
  },
  noPublicada: 'La inducción general aún no está publicada.',
} as const;
