import type { InduccionContent } from '@modules/sst/domain/types';
import { induccionContent } from '@modules/sst/data/induccion.data';

/**
 * Recorrido de contratistas y visitantes (`/contratistas`, 0012). Las secciones y actividades vienen de
 * `GET /api/contratistas/programa`; aquí solo cambian los textos respecto a la inducción del trabajador. El
 * certificado de ingreso lo genera el responsable SST desde el panel cuando revisa los documentos.
 */
const induccion = {
  ...induccionContent,
  title: 'Ingreso de contratistas y visitantes',
  intro:
    'Antes de ingresar al proyecto: mira la inducción de seguridad, presenta la evaluación, diligencia los formatos y adjunta tus documentos. Tu avance se guarda en el servidor.',
  shortTitle: 'Ingreso de contratistas',
  programa: {
    ...induccionContent.programa,
    certificateLocked: 'Lo emite el responsable SST',
    certificateLockedTitle: 'Tu certificado de ingreso aún no está listo',
    certificateLockedMessage:
      'Lo genera el responsable SST cuando completes las actividades y apruebe tus documentos. Te faltan {pendientes}.',
    toastComplete: '¡Completaste el ingreso! Tu certificado está listo.',
    sidebarTitle: 'Tu ingreso',
    sectionsLabel: 'Actividades del ingreso',
  },
} satisfies InduccionContent;

export const contratistasContent = {
  title: induccion.title,
  intro: induccion.intro,
  induccion,
} as const;
