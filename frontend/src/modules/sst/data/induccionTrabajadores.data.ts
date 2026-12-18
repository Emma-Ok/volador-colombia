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
    toastComplete: '¡Completaste la inducción! Tu certificado está listo.',
    sidebarTitle: 'Tu inducción',
    sectionsLabel: 'Pasos de la inducción',
  },
} satisfies InduccionContent;
