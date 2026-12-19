import type { InduccionContent } from '@modules/sst/domain/types';
import { induccionContent } from '@modules/sst/data/induccion.data';

/**
 * Inducción de trabajadores y contratistas (`/induccion`, 0040): un video, la evaluación y la identificación de
 * peligros, y al final un certificado IND-. El contenido llega de `GET /api/induccion/programa`; aquí solo los textos.
 */
export const induccionTrabajadoresContent = {
  ...induccionContent,
  title: 'Inducción de trabajadores y contratistas',
  intro: 'Mira el video, presenta la evaluación e identifica los peligros de tu labor. Al terminar recibes tu certificado.',
  shortTitle: 'Inducción',
  programa: {
    ...induccionContent.programa,
    sidebarTitle: 'Tu inducción',
    sectionsLabel: 'Pasos de la inducción',
    toastComplete: '¡Completaste la inducción general! Tu certificado IND- está listo.',
    modulo: {
      ...induccionContent.programa.modulo,
      // 1 Video → 2 Evaluación → 3 Identificación de peligros → 4 Certificado.
      pasos: { video: 'Video', evaluacion: 'Evaluación', peligros: 'Identificación de peligros', asistencia: 'Certificado' },
      verResultado: 'Ver mi certificado',
      continuarPeligros: 'Continuar a la identificación de peligros',
    },
  },
} satisfies InduccionContent;
