import type { DocumentActivity, InductionProgram } from '@modules/sst/domain/types';
import { canvaInductionPresentation, driveVideos, officeOnlineViewer } from '@modules/sst/data/media.data';

/**
 * Inducción SG-SST — Proyecto Cobrasco.
 * Fuente de verdad de la inducción (medios compartidos en `media.data.ts`; canal de reportes en `reports.data.ts`).
 * Los componentes no contienen textos de negocio.
 *
 * TODO(datos):
 *  - IDs reales de los videos de Drive: en `media.data.ts` (compartidos con la biblioteca de capacitaciones).
 *  - Formatos oficiales en `public/docs/sst/` (Word/Excel). Si se reemplaza un archivo, actualiza `fileSizeBytes`
 *    (lo verifica `tests/e2e/formats.spec.ts`).
 *  - Correo del área de SST: agregar `completion.contactEmail` (el resumen final ofrecerá copiarlo).
 *  - Ficha técnica (`meta`): duración real de la presentación, de los videos (`durationMinutes` en `media.data.ts`)
 *    y de los formularios. Mientras no se conozca se muestra "Por confirmar" (no se inventa).
 */

const SIGNATURE_NOTICE = 'Requiere firma y retorno por correo';

const documents = [
  {
    kind: 'document',
    id: 'doc-th-for-011',
    code: 'TH-FOR-011',
    title: 'Formato de autorización',
    downloadUrl: '/docs/sst/th-for-011-autorizacion-tratamiento-datos-uso-imagen.docx',
    fileType: 'docx',
    fileSizeBytes: 39_400,
    downloadFileName: 'TH-FOR-011 Formato Autorización para el tratamiento de datos personales y uso de imagen.docx',
    requiresSignature: true,
  },
  {
    kind: 'document',
    id: 'doc-sst-for-093',
    code: 'SST-FOR-093',
    title: 'Formato de evaluación',
    downloadUrl: '/docs/sst/sst-for-093-evaluacion-induccion-reinduccion.docx',
    fileType: 'docx',
    fileSizeBytes: 479_969,
    downloadFileName: 'SST-FOR-093 Formato de evaluación de inducción y reinducción SG-SST.docx',
    requiresSignature: true,
  },
  {
    kind: 'document',
    id: 'doc-sst-for-011',
    code: 'SST-FOR-011',
    title: 'Matriz de perfil',
    downloadUrl: '/docs/sst/sst-for-011-matriz-perfil-sociodemografico.xlsx',
    fileType: 'xlsx',
    fileSizeBytes: 157_144,
    downloadFileName: 'SST-FOR-011 Matriz de perfil sociodemográfico.xlsx',
    requiresSignature: true,
  },
  {
    kind: 'document',
    id: 'doc-sst-for-057',
    code: 'SST-FOR-057',
    title: 'Reporte de condiciones de salud',
    downloadUrl: '/docs/sst/sst-for-057-reporte-condiciones-salud.docx',
    fileType: 'docx',
    fileSizeBytes: 44_104,
    downloadFileName: 'SST-FOR-057 Reporte de condiciones de salud.docx',
    requiresSignature: true,
  },
] as const satisfies readonly DocumentActivity[];

export const cobrascoInduction = {
  id: 'cobrasco',
  projectName: 'Proyecto Cobrasco',
  title: 'Inducción en Seguridad y Salud en el Trabajo',
  shortTitle: 'Inducción SG-SST',
  intro:
    'Completa los tres pasos de la inducción del SG-SST antes de iniciar labores. Tu avance se guarda automáticamente en este dispositivo.',
  steps: [
    {
      id: 'documentacion',
      order: 1,
      title: 'Documentación y formatos oficiales',
      shortTitle: 'Formatos',
      anchor: 'formatos',
      icon: 'file-text',
      description: 'Descarga cada formato, diligéncialo y fírmalo.',
      activities: documents,
    },
    {
      id: 'capacitaciones',
      order: 2,
      title: 'Capacitaciones obligatorias',
      shortTitle: 'Capacitación',
      anchor: 'capacitacion',
      icon: 'film',
      description: 'Mira la presentación y cada video completo.',
      activities: [
        {
          kind: 'presentation',
          id: 'presentacion-induccion-sg-sst',
          title: canvaInductionPresentation.title,
          description: canvaInductionPresentation.description,
          provider: canvaInductionPresentation.provider,
          embedUrl: canvaInductionPresentation.embedUrl,
          externalUrl: canvaInductionPresentation.externalUrl,
        },
        {
          kind: 'video',
          id: 'video-peligros-controles',
          ...driveVideos.hazardsAndControls,
        },
        {
          kind: 'video',
          id: 'video-politicas',
          ...driveVideos.policies,
        },
        {
          kind: 'video',
          id: 'video-actos-condiciones-inseguras',
          ...driveVideos.unsafeActs,
        },
      ],
    },
    {
      id: 'evaluacion-asistencia',
      order: 3,
      title: 'Evaluación y registros de asistencia',
      shortTitle: 'Evaluación',
      anchor: 'evaluacion',
      icon: 'clipboard',
      description: 'Responde la evaluación y firma cada registro de asistencia.',
      activities: [
        {
          kind: 'form',
          id: 'form-evaluacion-sg-sst',
          title: 'Evaluación de conocimientos SG-SST',
          formUrl:
            'https://docs.google.com/forms/d/e/1FAIpQLSdHZrplerKObLj6g6Zwg3yArIZuQ6i7zGPknig37lQZx1KRhQ/viewform',
        },
        {
          kind: 'form',
          id: 'form-asistencia-induccion-general',
          title: 'Registro de asistencia – Inducción general del SG-SST',
          formUrl: 'https://forms.gle/7qX5iDQw2UHRuKxq8',
        },
        {
          kind: 'form',
          id: 'form-asistencia-politicas',
          title: 'Registro de asistencia – Socialización de políticas',
          formUrl: 'https://forms.gle/gATaG1X1o3tTqXWu6',
        },
        {
          kind: 'form',
          id: 'form-asistencia-actos-condiciones',
          title: 'Registro de asistencia – Socialización de actos y condiciones inseguras',
          formUrl: 'https://forms.gle/JEZD6v3jLRCFMwni6',
        },
      ],
    },
  ],
  // Ficha técnica: valores por defecto. Cada actividad solo declara `meta` si su valor real difiere.
  // TODO(datos): confirmar con el área de SG-SST las duraciones de presentación, videos y formularios.
  metaDefaults: {
    documentMinutes: 3,
    owner: 'SG-SST · Proyecto Cobrasco',
  },
  documentViewer: officeOnlineViewer,
  completion: {
    anchor: 'resumen',
    title: '¡Completaste la inducción!',
    message:
      'Último paso: envía por correo al área de SST los formatos diligenciados y firmados, junto con los soportes de asistencia y de la evaluación.',
    sealLabel: 'Inducción SG-SST completa',
    checklistTitle: 'Antes de enviar el correo, verifica que adjuntas',
    checklist: [
      ...documents.map((d) => ({ id: d.id, code: d.code, label: `${d.title} (diligenciado y firmado)` })),
      { id: 'soportes-asistencia', label: 'Soportes de los registros de asistencia' },
      { id: 'soporte-evaluacion', label: 'Soporte de la evaluación de conocimientos SG-SST' },
    ],
    // TODO(datos): contactEmail: '<correo del área de SST>',
    copyEmail: 'Copiar correo del área de SST',
    emailCopied: 'Correo copiado',
  },
  labels: {
    signatureNotice: SIGNATURE_NOTICE,
    primaryAction: {
      document: 'Descargar formato',
      presentation: 'Ver presentación',
      form: 'Abrir formulario',
    },
    formExplanation:
      'El formulario se abre en una pestaña nueva. Cuando lo envíes, vuelve aquí y confírmalo para sumar a tu progreso.',
    formReturnPrompt: '¿Ya lo enviaste? Márcalo como enviado para sumar a tu progreso.',
    confirm: {
      document: 'Marcar como firmado',
      video: 'Marcar como visto',
      presentation: 'Marcar como visto',
      form: 'Marcar como enviado',
    },
    undo: 'Deshacer',
    reset: 'Reiniciar progreso',
    resetConfirm: '¿Seguro que quieres reiniciar tu progreso? Se desmarcarán todas las actividades.',
    progressTemplate: '{completed} de {total} actividades completadas',
    stepProgressTemplate: '{completed}/{total}',
    percentTemplate: '{percent}%',
    progressAriaLabel: 'Progreso de la inducción',
    loading: 'Cargando tu progreso…',
    stepLabel: 'Paso',
    stepsNavLabel: 'Pasos de la inducción',
    headerLinksLabel: 'Accesos rápidos',
    detailRegionLabel: 'Detalle de la actividad',
    status: { done: 'Completado', pending: 'Pendiente', unavailable: 'Disponible próximamente' },
    completedBadge: 'Completado',
    unavailable: 'Próximamente',
    selectTaskHint: 'Elige una actividad de la lista para ver qué hacer.',
    openExternal: 'Abrir en pestaña nueva',
    embedFallbackHint: '¿No carga? Ábrelo en una pestaña nueva.',
    video: {
      fullscreen: 'Pantalla completa',
      exitFullscreen: 'Salir de pantalla completa',
      openInProvider: '¿No carga? Abrir en Drive',
    },
    fileTypes: { pdf: 'PDF', docx: 'Word', xlsx: 'Excel' },
    close: 'Cerrar',
    dock: {
      continue: 'Continuar: {title}',
      nextStep: 'Ir al paso {order}: {title}',
      summary: 'Ver resumen final',
      backToSteps: 'Volver a los pasos',
    },
    toast: {
      activityDone: 'Actividad completada · {completed}/{total}',
      stepDone: 'Paso {order} completado',
      reset: 'Progreso reiniciado',
    },
    kinds: { document: 'Formato', video: 'Video', presentation: 'Presentación', form: 'Formulario' },
    meta: {
      duration: 'Duración',
      modality: 'Modalidad',
      owner: 'Responsable',
      durationTemplate: '~{minutes} min',
      durationUnknown: 'Por confirmar',
      modalities: {
        'download-sign-email': 'Descarga, firma y envío por correo',
        'watch-required': 'Visualización obligatoria',
        'fill-online': 'Diligenciamiento en línea',
        read: 'Lectura',
      },
    },
    preview: {
      show: 'Vista previa',
      hide: 'Ocultar vista previa',
      frameTitle: 'Vista previa de {title}',
      unavailableTitle: 'La vista previa no está disponible en este dispositivo',
      unavailableDescription: 'Ábrelo en una pestaña nueva o descárgalo para verlo completo.',
      placeholderTitle: 'Formato en preparación',
      placeholderDescription: 'Mientras se publica, solicítalo al área de SG-SST.',
      publishedOnlyTitle: 'La vista previa funciona en el sitio publicado',
      publishedOnlyDescription: 'Aquí puedes descargar el formato para abrirlo en tu equipo.',
      loading: 'Cargando vista previa…',
    },
    navigation: {
      regionLabel: 'Navegación entre actividades',
      previous: 'Anterior',
      next: 'Siguiente',
      finish: 'Finalizar',
      positionTemplate: '{index} / {total}',
      announceTemplate: 'Actividad {index} de {total}: {title}',
      shortcutsHint: 'Atajos: ← y → (o J y K) para cambiar de actividad; [ para contraer el panel.',
    },
    sidebar: {
      collapse: 'Contraer panel lateral',
      expand: 'Expandir panel lateral',
      sectionTooltipTemplate: '{title}: {completed}/{total} · {pending} pendientes',
      pendingBadgeTemplate: '{count} pendientes',
    },
  },
} satisfies InductionProgram;
