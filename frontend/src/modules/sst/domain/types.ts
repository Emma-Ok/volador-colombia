import type { EstadoDosis, EstadoVacuna } from '@volador/shared';
import type { EstadoRequisito, RequisitoContratista } from '@volador/shared/reglas';
export type * from './types/portal';
export type * from './types/capacitacion';

/* ------------------------------------------------------------------ */
/* Medios compartidos (inducción + biblioteca de capacitaciones)       */
/* ------------------------------------------------------------------ */

/** Contenido incrustable en el visor (`MediaPreviewModal`). */
export interface MediaItem {
  readonly id: string;
  readonly title: string;
  readonly embedUrl: string;
  /** Respaldo si el embed no carga: se abre en pestaña nueva. */
  readonly externalUrl: string;
}

export type PresentationProvider = 'canva' | 'drive' | 'other';

/* ------------------------------------------------------------------ */
/* Inducción                                                           */
/* ------------------------------------------------------------------ */

/** Cómo se cumple una actividad (ficha técnica del panel de detalle). */
export type ActivityModality = 'download-sign-email' | 'watch-required' | 'fill-online' | 'read';

/**
 * Ficha técnica de una actividad. Todo es opcional: `resolveActivityMeta` completa lo que falte con los valores
 * por defecto de su tipo. Solo se escribe en datos lo que difiere del defecto.
 */
export interface ActivityMeta {
  /** Duración estimada en minutos. */
  readonly estimatedMinutes?: number;
  readonly modality?: ActivityModality;
  /** Área responsable. */
  readonly owner?: string;
}

interface BaseActivity {
  /** Id estable en kebab-case. Es la clave de progreso: no cambiarlo una vez publicado. */
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  /** Si es `false`, la actividad se muestra pero no suma al progreso. Por defecto `true`. */
  readonly countsTowardProgress?: boolean;
  readonly meta?: ActivityMeta;
}

/** Tipo real del archivo de un formato: define la vista previa y la etiqueta "Word · 44 KB". */
export type DocumentFileType = 'pdf' | 'docx' | 'xlsx';

export interface DocumentActivity extends BaseActivity {
  readonly kind: 'document';
  readonly code: string;
  /** Ruta pública del archivo (`/docs/sst/<slug>.<ext>`). */
  readonly downloadUrl: string;
  readonly fileType: DocumentFileType;
  /** Peso del archivo en bytes (una prueba lo compara con el archivo publicado). */
  readonly fileSizeBytes: number;
  /** Nombre legible con el que se guarda la descarga (atributo `download`). */
  readonly downloadFileName: string;
  readonly requiresSignature: boolean;
  /** `true` mientras el archivo no esté publicado en `public/docs/`: la vista previa muestra "Formato en preparación". */
  readonly isPlaceholder?: boolean;
}

/**
 * Visor en línea de Office (Word/Excel). Recibe la URL absoluta y pública del archivo, codificada, al final:
 * `embed` va en un iframe y `page` se abre en pestaña nueva.
 */
export interface OfficeViewer {
  readonly embedUrlPrefix: string;
  readonly pageUrlPrefix: string;
}

export interface VideoActivity extends BaseActivity {
  readonly kind: 'video';
  readonly embedUrl: string;
  readonly externalUrl: string;
  readonly isPlaceholder: boolean;
  /** Duración real del video (desde `media.data.ts`); tiene prioridad sobre `meta.estimatedMinutes`. */
  readonly durationMinutes?: number;
}

export interface PresentationActivity extends BaseActivity {
  readonly kind: 'presentation';
  readonly embedUrl: string;
  readonly externalUrl: string;
  readonly provider: PresentationProvider;
}

export interface FormActivity extends BaseActivity {
  readonly kind: 'form';
  readonly formUrl: string;
}

export type Activity = DocumentActivity | VideoActivity | PresentationActivity | FormActivity;
export type ActivityKind = Activity['kind'];
/** Actividades que se ven en el visor de medios. */
export type MediaActivity = VideoActivity | PresentationActivity;

/** Textos de la ficha técnica (`MetaList`) del panel de detalle. */
export interface ActivityMetaLabels {
  readonly duration: string;
  readonly modality: string;
  readonly owner: string;
  /** Admite `{minutes}`. */
  readonly durationTemplate: string;
  /** Duración sin dato (ni del video ni estimada). */
  readonly durationUnknown: string;
  readonly modalities: Readonly<Record<ActivityModality, string>>;
}

/** Valores por defecto de la ficha técnica (datos de negocio, no van en la lógica). */
export interface ActivityMetaDefaults {
  readonly documentMinutes: number;
  readonly owner: string;
}

/** Textos de la vista previa de formatos. */
export interface DocumentPreviewLabels {
  readonly show: string;
  readonly hide: string;
  /** Admite `{title}`. Título accesible del iframe. */
  readonly frameTitle: string;
  /** Fallback: móvil sin visor de PDF embebido o el PDF no cargó. */
  readonly unavailableTitle: string;
  readonly unavailableDescription: string;
  /** Fallback: el PDF aún es un marcador. */
  readonly placeholderTitle: string;
  readonly placeholderDescription: string;
  /** Word/Excel en desarrollo o en la red local: el visor de Office solo lee archivos publicados en internet. */
  readonly publishedOnlyTitle: string;
  readonly publishedOnlyDescription: string;
  readonly loading: string;
}

/** Video incrustado: pantalla completa sin salir del portal y respaldo en el proveedor. */
export interface VideoFrameLabels {
  readonly fullscreen: string;
  /** Nombre accesible de la X que cierra la pantalla completa. */
  readonly exitFullscreen: string;
  /** Enlace secundario al proveedor ("¿No carga? Abrir en Drive"). */
  readonly openInProvider: string;
}

/** Barra Anterior / Siguiente del detalle. */
export interface ActivityNavLabels {
  readonly regionLabel: string;
  readonly previous: string;
  readonly next: string;
  /** Sustituye a "Siguiente" en la última actividad cuando la inducción está completa (abre el resumen). */
  readonly finish: string;
  /** Admite `{index}` y `{total}`. */
  readonly positionTemplate: string;
  /** Anuncio `aria-live` al navegar. Admite `{index}`, `{total}` y `{title}`. */
  readonly announceTemplate: string;
  /** Atajos de teclado (escritorio), para `aria-keyshortcuts` y la ayuda. */
  readonly shortcutsHint: string;
}

/** Textos del panel lateral y del detalle de un formato (reutilizados de la inducción original). */
export interface InductionLabels {
  readonly signatureNotice: string;
  /** Acción principal por tipo: "Descargar formato", "Ver presentación", "Abrir formulario". */
  readonly primaryAction: Readonly<Record<Exclude<ActivityKind, 'video'>, string>>;
  /** Texto explicativo de la hoja de un formulario. */
  readonly formExplanation: string;
  /** Aviso al volver al portal tras abrir un formulario. */
  readonly formReturnPrompt: string;
  /** Confirmaciones por tipo de actividad ("Marcar como firmado"). */
  readonly confirm: Readonly<Record<ActivityKind, string>>;
  /** Admite `{completed}`, `{total}` y `{percent}`. */
  readonly progressTemplate: string;
  /** Admite `{completed}` y `{total}`. */
  readonly stepProgressTemplate: string;
  readonly percentTemplate: string;
  readonly progressAriaLabel: string;
  readonly loading: string;
  readonly headerLinksLabel: string;
  readonly detailRegionLabel: string;
  readonly completedBadge: string;
  readonly unavailable: string;
  readonly openExternal: string;
  readonly embedFallbackHint: string;
  readonly video: VideoFrameLabels;
  /** Tipo de archivo de un formato, junto a "Descargar formato" ("Word · 44 KB"). */
  readonly fileTypes: Readonly<Record<DocumentFileType, string>>;
  readonly close: string;
  readonly kinds: Readonly<Record<ActivityKind, string>>;
  readonly meta: ActivityMetaLabels;
  readonly preview: DocumentPreviewLabels;
  readonly navigation: ActivityNavLabels;
}

/** Tipos de actividad del programa (los define el servidor; aquí solo sus textos). */
export type TipoActividadUi = 'formato' | 'enlace' | 'video' | 'evaluacion' | 'peligros' | 'asistencia' | 'modulo' | 'documento';

/** Documentos y vacunas del contratista (0013). */
export interface DocumentosTexts {
  readonly nombres: Readonly<Record<RequisitoContratista, string>>;
  readonly estados: Readonly<Record<EstadoRequisito, string>>;
  /** Vacunas, dosis por dosis (0037). */
  readonly vacunas: {
    readonly estados: Readonly<Record<EstadoVacuna, string>>;
    readonly estadosDosis: Readonly<Record<EstadoDosis, string>>;
    /** `{fecha}`. */
    readonly teToca: string;
    /** Sin fecha todavía: depende de la dosis anterior. */
    readonly sinFecha: string;
    readonly atrasada: string;
    /** `{motivo}`. */
    readonly rechazada: string;
    readonly cargar: string;
    readonly volverACargar: string;
  };
  readonly ayudaArchivo: string;
  readonly elegirArchivo: string;
  readonly subir: string;
  readonly subiendo: string;
  /** Barra de avance: "Subiendo… {porcentaje} %". */
  readonly subiendoProgreso: string;
  /** Mientras se reduce la foto antes de subirla. */
  readonly preparandoFoto: string;
  /** Foto reducida: "Foto ajustada para subirla más rápido: {antes} → {despues}". */
  readonly fotoReducida: string;
  /** Botón de envío tras un fallo de red o de tiempo. */
  readonly reintentar: string;
  readonly cancelarSubida: string;
  readonly subidaCancelada: string;
  /** La señal se cayó a mitad de la subida (sin avance un buen rato). */
  readonly errorTiempo: string;
  readonly reemplazar: string;
  readonly vigenciaLegend: string;
  readonly vigenciaHint: string;
  readonly vigente: string;
  /** Datos que acompañan al certificado de ARL y al concepto de aptitud médica (0036). */
  readonly datos: {
    readonly elegir: string;
    readonly clase: string;
    readonly claseHint: string;
    /** `{clase}` en romanos y `{fecha}` de expedición. */
    readonly claseEnviada: string;
    readonly tipoExamen: string;
    readonly concepto: string;
    readonly conceptoHint: string;
    readonly fechaExpedicion: string;
    readonly fechaExamen: string;
    readonly fechaFutura: string;
    readonly faltaClase: string;
    readonly faltaTipo: string;
    readonly faltaConcepto: string;
    readonly faltaAutorizacion: string;
  };
  readonly dosisTitulo: string;
  readonly dosisFechaLegend: string;
  readonly dosisConSoporte: string;
  readonly archivosTitulo: string;
  readonly verArchivo: string;
  readonly noPosee: string;
  readonly noPoseeMotivo: string;
  readonly noPoseeMotivoHint: string;
  readonly noPoseeConfirmar: string;
  readonly cancelar: string;
  readonly noPoseeRegistrada: string;
  readonly novedadAceptada: string;
  readonly rechazadoTitulo: string;
  readonly aprobadoMensaje: string;
  /** Aprobado pero con la vigencia vencida (seguridad social): hay que subir el soporte renovado. */
  readonly aprobadoVencido: string;
  readonly faltaArchivo: string;
  readonly faltaFecha: string;
  readonly archivoGrande: string;
  readonly archivoTipo: string;
  readonly toastSubido: string;
  readonly toastNoPosee: string;
  readonly errorRed: string;
  readonly sinDatos: string;
}

/** Módulo (video → evaluación → peligros → asistencia automática): stepper, resumen en el panel lateral y cierre. */
export interface ModuloTexts {
  /** Nombre corto de cada paso (stepper y resumen de la fila). */
  readonly pasos: Readonly<Record<'video' | 'evaluacion' | 'peligros' | 'asistencia', string>>;
  /** Región accesible del stepper: "Pasos del módulo". */
  readonly stepperLabel: string;
  /** Resumen de la fila: "{paso} ✓" y "{paso} pendiente"; al terminar, "Asistencia registrada". */
  readonly pasoListo: string;
  readonly pasoPendiente: string;
  readonly pasoEnCurso: string;
  readonly asistenciaRegistrada: string;
  /** Lector de pantalla en el stepper: "Paso {n} de {total}: {paso}, {estado}". */
  readonly pasoAria: string;
  readonly estadoPaso: Readonly<Record<'completada' | 'en_progreso' | 'pendiente' | 'actual', string>>;
  /** Botones para avanzar en la misma página. */
  readonly continuarAsistencia: string;
  readonly continuarEvaluacion: string;
  readonly continuarPeligros: string;
  readonly verResultado: string;
  /** Al reprobar: volver al paso del video. */
  readonly volverVideo: string;
  /** Pantalla final: "Módulo completado ✓" · "Asistencia registrada el {fecha}." */
  readonly completadoTitulo: string;
  readonly completadoMensaje: string;
  /** Repaso opcional del video (módulo ya completo). */
  readonly repasarVideo: string;
  /** El paso anterior aún no está completo (p. ej. abrir la evaluación sin terminar el video). */
  readonly pasoBloqueado: string;
  /** Paso ya hecho al volver a abrirlo. */
  readonly evaluacionLista: string;
  readonly peligrosListos: string;
}

/** Textos del recorrido unificado `/sst` (panel lateral + detalle de cada actividad + certificado). */
export interface ProgramaTexts {
  /** Etiqueta de cada tipo de actividad (badge del detalle y meta de la fila). */
  readonly kinds: Readonly<Record<TipoActividadUi, string>>;
  readonly modulo: ModuloTexts;
  /** Estado de cada fila para lectores de pantalla. */
  readonly status: Readonly<Record<'completada' | 'en_progreso' | 'pendiente' | 'bloqueada', string>>;
  /** Fila bloqueada: "Primero completa «{titulo}»". */
  readonly lockedHint: string;
  /** Título del aviso de una actividad bloqueada. */
  readonly lockedTitle: string;
  /** Asistencia pendiente: "Se registra sola al completar «{titulo}»." */
  readonly asistenciaPending: string;
  /** Asistencia registrada: "Registrada el {fecha} al completar «{titulo}»." */
  readonly asistenciaDone: string;
  /** Botón hacia la actividad de origen o la dependencia: "Ir a «{titulo}»". */
  readonly goTo: string;
  /** "Completada el {fecha}". */
  readonly completedOn: string;
  /** "Continuar: {title}" (barra de acción). */
  readonly continue: string;
  /** Barra de acción con el programa completo. */
  readonly viewCertificate: string;
  /** Entrada final del panel lateral. */
  readonly certificateEntry: string;
  readonly certificateLocked: string;
  readonly certificateLockedTitle: string;
  readonly certificateLockedMessage: string;
  /** Enlace (lectura opcional). */
  readonly enlaceOpen: string;
  readonly enlaceConfirm: string;
  readonly optional: string;
  /** Toasts (uno por acción del trabajador). */
  readonly toastDone: string;
  readonly toastComplete: string;
  readonly saveError: string;
  /** Móvil: botón que abre el panel lateral en un drawer. */
  readonly openSidebar: string;
  /** Mientras llega el JavaScript de la página (señal lenta): los controles aún no responden. */
  readonly hydrating: string;
  readonly sidebarTitle: string;
  /** Sección del panel lateral (región accesible). */
  readonly sectionsLabel: string;
  /** Evaluación ya aprobada (al volver a abrirla). */
  readonly evaluacionDoneTitle: string;
  readonly evaluacionDoneMessage: string;
  /** Identificación ya registrada (al volver a abrirla). */
  readonly peligrosDoneTitle: string;
  readonly peligrosDoneMessage: string;
}

/** Contenido de la inducción en el portal: lo que no vive en la base (textos, visor, ficha técnica). */
export interface InduccionContent {
  /** Título de la página (`<title>`). */
  readonly title: string;
  readonly intro: string;
  /** Respaldo del encabezado si el programa no trae proyecto. */
  readonly shortTitle: string;
  readonly metaDefaults: ActivityMetaDefaults;
  /** Visor de los formatos Word/Excel. */
  readonly documentViewer: OfficeViewer;
  readonly labels: InductionLabels;
  readonly programa: ProgramaTexts;
}
