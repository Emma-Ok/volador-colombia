import type { InduccionContent } from '@modules/sst/domain/types';
import { officeOnlineViewer } from '@modules/sst/data/media.data';

/**
 * Inducción SG-SST en el portal (`/sst`). Las secciones y actividades (formatos, videos, evaluación,
 * identificación de peligros y asistencias) viven en la base de datos y llegan por `GET /api/sst/programa`; aquí
 * solo están los textos de la interfaz, el visor de los formatos y la ficha técnica por defecto.
 *
 * Archivos de los formatos: `public/docs/sst/` (los publica `supabase/migrations/0005_programa_actividades.sql`
 * con su peso en bytes; si se reemplaza un archivo, actualiza el peso en la actividad).
 */

const SIGNATURE_NOTICE = 'Requiere firma y retorno por correo';

export const induccionContent = {
  title: 'Inducción en Seguridad y Salud en el Trabajo',
  intro:
    'Completa las actividades de la inducción del SG-SST antes de iniciar labores. Tu avance se guarda en el servidor: puedes seguir desde cualquier celular.',
  shortTitle: 'Inducción SG-SST',
  // Ficha técnica: valores por defecto. Cada actividad solo declara `meta` si su valor real difiere.
  // TODO(datos): confirmar con el área de SG-SST las duraciones de presentación, videos y formularios.
  metaDefaults: {
    documentMinutes: 3,
    owner: 'SG-SST · Proyecto Cobrasco',
  },
  documentViewer: officeOnlineViewer,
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
    progressTemplate: '{completed} de {total} actividades completadas',
    stepProgressTemplate: '{completed}/{total}',
    percentTemplate: '{percent}%',
    progressAriaLabel: 'Progreso de la inducción',
    loading: 'Cargando tu progreso…',
    headerLinksLabel: 'Accesos rápidos',
    detailRegionLabel: 'Detalle de la actividad',
    completedBadge: 'Completado',
    unavailable: 'Próximamente',
    openExternal: 'Abrir en pestaña nueva',
    embedFallbackHint: '¿No carga? Ábrelo en una pestaña nueva.',
    video: {
      fullscreen: 'Pantalla completa',
      exitFullscreen: 'Salir de pantalla completa',
      openInProvider: '¿No carga? Abrir en Drive',
    },
    fileTypes: { pdf: 'PDF', docx: 'Word', xlsx: 'Excel' },
    close: 'Cerrar',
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
      finish: 'Certificado',
      positionTemplate: '{index} / {total}',
      announceTemplate: 'Actividad {index} de {total}: {title}',
      shortcutsHint: 'Atajos: ← y → (o J y K) para cambiar de actividad.',
    },
  },
  programa: {
    kinds: {
      formato: 'Formato',
      enlace: 'Lectura',
      video: 'Video',
      evaluacion: 'Evaluación',
      peligros: 'Identificación de peligros',
      asistencia: 'Asistencia',
      modulo: 'Módulo',
      documento: 'Documento',
    },
    modulo: {
      pasos: { video: 'Video', evaluacion: 'Evaluación', peligros: 'Peligros', asistencia: 'Asistencia' },
      stepperLabel: 'Pasos del módulo',
      pasoListo: '{paso} ✓',
      pasoPendiente: '{paso} pendiente',
      pasoEnCurso: '{paso} en curso',
      asistenciaRegistrada: 'Asistencia registrada',
      pasoAria: 'Paso {n} de {total}: {paso}, {estado}',
      estadoPaso: { completada: 'completado', en_progreso: 'en curso', pendiente: 'pendiente', actual: 'paso actual' },
      continuarEvaluacion: 'Continuar a la evaluación',
      continuarPeligros: 'Continuar a la identificación de peligros',
      verResultado: 'Terminar el módulo',
      volverVideo: 'Volver a ver el video',
      completadoTitulo: 'Módulo completado ✓',
      completadoMensaje: 'Asistencia registrada el {fecha}.',
      repasarVideo: 'Repasar el video',
      pasoBloqueado: 'Primero termina el paso anterior.',
      evaluacionLista: 'Ya aprobaste la evaluación de este módulo',
      peligrosListos: 'Ya registraste tu identificación de peligros',
    },
    status: { completada: 'Completada', en_progreso: 'En progreso', pendiente: 'Pendiente', bloqueada: 'Bloqueada' },
    lockedHint: 'Primero completa «{titulo}»',
    lockedTitle: 'Esta actividad aún está bloqueada',
    asistenciaPending: 'Se registra sola al completar «{titulo}».',
    asistenciaDone: 'Registrada el {fecha} al completar «{titulo}».',
    goTo: 'Ir a «{titulo}»',
    completedOn: 'Completada el {fecha}',
    continue: 'Continuar: {title}',
    viewCertificate: 'Ver mi certificado',
    certificateEntry: 'Certificado',
    certificateLocked: 'Al completar todas las actividades',
    certificateLockedTitle: 'Tu certificado aún no está listo',
    certificateLockedMessage: 'Se emite solo cuando completes todas las actividades obligatorias. Te faltan {pendientes}.',
    enlaceOpen: 'Abrir enlace',
    enlaceConfirm: 'Marcar como leído',
    optional: 'Opcional',
    toastDone: 'Actividad completada · {completed}/{total}',
    toastComplete: '¡Completaste la inducción! Tu certificado está listo.',
    saveError: 'No se pudo guardar. Revisa tu señal e intenta de nuevo.',
    openSidebar: 'Actividades',
    hydrating: 'Cargando la actividad…',
    sidebarTitle: 'Tu inducción',
    sectionsLabel: 'Actividades de la inducción',
    evaluacionDoneTitle: 'Aprobaste la evaluación',
    evaluacionDoneMessage: 'Esta actividad ya está completa. Sigue con la siguiente.',
    peligrosDoneTitle: 'Ya registraste tu identificación de peligros',
    peligrosDoneMessage: 'Se guarda una sola vez. Gracias por ayudar a prevenir accidentes.',
  },
} satisfies InduccionContent;
