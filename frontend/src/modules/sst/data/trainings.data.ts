import type { TrainingLibrary } from '@modules/sst/domain/types';
import { canvaInductionPresentation, driveVideos, ipvrdcTrainingGuide } from '@modules/sst/data/media.data';

/**
 * Biblioteca de capacitaciones SG-SST (solo consulta, sin progreso).
 * Las URLs salen de `media.data.ts`, compartidas con la inducción.
 */
export const sstTrainingLibrary = {
  title: 'Biblioteca de capacitaciones',
  intro:
    'Presentaciones y videos de SG-SST para consultar cuando los necesites: antes de iniciar labores, en una reinducción o para repasar un tema.',
  pageHref: '/sst/capacitaciones',
  categories: [
    {
      id: 'induccion-reinduccion',
      title: 'Inducción y reinducción',
      description: 'Material base que todo colaborador revisa al ingresar y en cada reinducción.',
      resources: [
        {
          id: 'canva-induccion-reinduccion-sg-sst',
          kind: 'presentation',
          title: canvaInductionPresentation.title,
          description: canvaInductionPresentation.description,
          provider: canvaInductionPresentation.provider,
          embedUrl: canvaInductionPresentation.embedUrl,
          externalUrl: canvaInductionPresentation.externalUrl,
          tags: ['Políticas', 'Emergencias', 'Rol del colaborador'],
        },
      ],
    },
    {
      id: 'socializacion',
      title: 'Socialización',
      description: 'Videos de socialización de peligros, políticas y reporte de condiciones inseguras.',
      resources: [
        {
          id: 'video-peligros-controles',
          kind: 'video',
          provider: 'drive',
          description: 'Peligros identificados en el proyecto y los controles que ya están en marcha.',
          tags: ['Peligros', 'Controles'],
          ...driveVideos.hazardsAndControls,
        },
        {
          id: 'video-politicas',
          kind: 'video',
          provider: 'drive',
          description: 'Políticas del SG-SST que aplican a colaboradores y contratistas.',
          tags: ['Políticas'],
          ...driveVideos.policies,
        },
        {
          id: 'video-actos-condiciones-inseguras',
          kind: 'video',
          provider: 'drive',
          description: 'Cómo identificar y reportar actos y condiciones inseguras en el frente de obra.',
          tags: ['Reportes', 'Prevención'],
          ...driveVideos.unsafeActs,
        },
      ],
    },
    {
      id: 'capacitaciones-adicionales',
      title: 'Capacitaciones adicionales',
      description: 'Formación complementaria por cargo, tarea o frente de obra.',
      resources: [
        {
          id: 'guia-capacitacion-ipvrdc',
          kind: 'document',
          provider: 'portal',
          ...ipvrdcTrainingGuide,
          tags: ['Peligros', 'Riesgos', 'Certificado'],
        },
      ],
    },
  ],
  labels: {
    open: 'Ver presentación',
    watch: 'Ver video',
    openExternal: 'Abrir en pestaña nueva',
    empty: 'Aún no hay capacitaciones en esta categoría. El área de SST las publicará aquí.',
    filterAll: 'Todas',
    filterGroup: 'Filtrar por categoría',
    comingSoon: 'Disponible próximamente',
    embedFallbackHint: '¿No carga? Ábrelo en una pestaña nueva.',
    fullscreen: 'Pantalla completa',
    exitFullscreen: 'Salir de pantalla completa',
    openInDrive: '¿No carga? Abrir en Drive',
  },
  kindLabels: { video: 'Video', presentation: 'Presentación', link: 'Enlace', document: 'Guía' },
  providerLabels: { drive: 'Google Drive', canva: 'Canva', youtube: 'YouTube', portal: 'PDF', other: 'Enlace externo' },
  close: 'Cerrar',
  quickAccessLabel: 'Biblioteca',
} satisfies TrainingLibrary;
