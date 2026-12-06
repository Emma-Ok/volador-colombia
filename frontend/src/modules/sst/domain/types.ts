import type { IconName } from '@core/ui/icons/iconNames';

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

export interface InductionStep {
  readonly id: string;
  readonly order: number;
  readonly title: string;
  /** Nombre corto para el selector de pasos (`StepRail`). */
  readonly shortTitle: string;
  /** Fragmento de URL del paso (`#formatos`). Estable: se comparte y se recarga. */
  readonly anchor: string;
  /** Icono de la sección en el rail contraído del panel lateral. */
  readonly icon: IconName;
  /** Instrucción de una línea. */
  readonly description: string;
  readonly activities: readonly Activity[];
}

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

/** Panel lateral contraíble (escritorio). */
export interface SidebarLabels {
  readonly collapse: string;
  readonly expand: string;
  /** Admite `{title}`, `{pending}`, `{completed}` y `{total}`. */
  readonly sectionTooltipTemplate: string;
  /** Admite `{count}`: pendientes de una sección (badge del rail). */
  readonly pendingBadgeTemplate: string;
}

export interface InductionLabels {
  readonly signatureNotice: string;
  /**
   * Acción principal por tipo: "Descargar formato", "Ver presentación", "Abrir formulario". El video no tiene:
   * se ve en el visor (con "Pantalla completa") y abrirlo en Drive es un enlace secundario.
   */
  readonly primaryAction: Readonly<Record<Exclude<ActivityKind, 'video'>, string>>;
  /** Texto explicativo de la hoja de un formulario. */
  readonly formExplanation: string;
  /** Aviso al volver al portal tras abrir un formulario. */
  readonly formReturnPrompt: string;
  /** Confirmaciones (casilla nativa) por tipo de actividad. */
  readonly confirm: Readonly<Record<ActivityKind, string>>;
  readonly undo: string;
  readonly reset: string;
  readonly resetConfirm: string;
  /** Admite `{completed}`, `{total}` y `{percent}`. */
  readonly progressTemplate: string;
  /** Admite `{completed}` y `{total}`. */
  readonly stepProgressTemplate: string;
  readonly percentTemplate: string;
  readonly progressAriaLabel: string;
  readonly loading: string;
  readonly stepLabel: string;
  readonly stepsNavLabel: string;
  readonly headerLinksLabel: string;
  readonly detailRegionLabel: string;
  /** Estado de cada fila (texto para lectores de pantalla). */
  readonly status: Readonly<Record<'done' | 'pending' | 'unavailable', string>>;
  readonly completedBadge: string;
  readonly unavailable: string;
  readonly selectTaskHint: string;
  readonly openExternal: string;
  readonly embedFallbackHint: string;
  readonly video: VideoFrameLabels;
  /** Tipo de archivo de un formato, junto a "Descargar formato" ("Word · 44 KB"). */
  readonly fileTypes: Readonly<Record<DocumentFileType, string>>;
  readonly close: string;
  /** Barra de acción inferior. `{title}` y `{order}` según el caso. */
  readonly dock: {
    readonly continue: string;
    readonly nextStep: string;
    readonly summary: string;
    readonly backToSteps: string;
  };
  /** Microcelebración al completar un paso. */
  readonly toast: {
    readonly activityDone: string;
    readonly stepDone: string;
    readonly reset: string;
  };
  readonly kinds: Readonly<Record<ActivityKind, string>>;
  readonly meta: ActivityMetaLabels;
  readonly preview: DocumentPreviewLabels;
  readonly navigation: ActivityNavLabels;
  readonly sidebar: SidebarLabels;
}

export interface CompletionChecklistItem {
  readonly id: string;
  /** Código de formato (se muestra en `font-mono`). */
  readonly code?: string;
  readonly label: string;
}

export interface InductionProgram {
  readonly id: string;
  readonly projectName: string;
  readonly title: string;
  /** Título corto para el encabezado compacto. */
  readonly shortTitle: string;
  readonly intro: string;
  readonly steps: readonly InductionStep[];
  readonly metaDefaults: ActivityMetaDefaults;
  /** Visor de los formatos Word/Excel. */
  readonly documentViewer: OfficeViewer;
  readonly completion: {
    /** Fragmento de URL del resumen final (`#resumen`). */
    readonly anchor: string;
    readonly title: string;
    readonly message: string;
    /** Texto del sello de cierre. */
    readonly sealLabel: string;
    readonly checklistTitle: string;
    readonly checklist: readonly CompletionChecklistItem[];
    /** Correo del área de SST. Si existe, el resumen ofrece copiarlo. */
    readonly contactEmail?: string;
    readonly copyEmail: string;
    readonly emailCopied: string;
  };
  readonly labels: InductionLabels;
}

/* ------------------------------------------------------------------ */
/* Accesos rápidos del módulo                                          */
/* ------------------------------------------------------------------ */

/** Acceso destacado del panel lateral (tarjeta de acción; botón de icono en el rail contraído). */
export interface QuickLink {
  readonly id: string;
  readonly title: string;
  /** Subtítulo de una línea bajo el título. */
  readonly description: string;
  readonly href: string;
  readonly icon: IconName;
  /** `danger`: acceso prioritario (reportar riesgos). */
  readonly tone: 'danger' | 'neutral';
}

/* ------------------------------------------------------------------ */
/* Canal de reportes                                                   */
/* ------------------------------------------------------------------ */

export interface ReportStep {
  /** Id estable en kebab-case. */
  readonly id: string;
  readonly title: string;
  readonly description?: string;
}

export interface UnsafeReportChannel {
  readonly title: string;
  readonly description: string;
  readonly examples: readonly string[];
  readonly examplesTitle: string;
  /** QR oficial (ruta pública), servido tal cual en "Descargar QR". */
  readonly qrImageSrc: string;
  /** Copia liviana del QR para mostrar (WebP) y su respaldo (PNG), generadas con `pnpm qr:display`. */
  readonly qrDisplaySrc: string;
  readonly qrDisplayFallbackSrc: string;
  /** Nombre del archivo al descargar el QR oficial. */
  readonly qrDownloadFileName: string;
  readonly qrAlt: string;
  readonly qrHint: string;
  /** Letra del separador entre el QR y "Reportar ahora" ("o"). */
  readonly qrSeparatorLabel: string;
  /** Título de la tarjeta de reporte (QR + "Reportar ahora"). */
  readonly credentialTitle: string;
  readonly reportUrl: string;
  /** `true` mientras `reportUrl` sea un marcador: el botón se muestra deshabilitado. */
  readonly reportUrlPending: boolean;
  readonly ctaLabel: string;
  /** Explica por qué "Reportar ahora" está deshabilitado (tooltip en escritorio, línea visible en táctil). */
  readonly ctaPendingHint: string;
  readonly howItWorksTitle: string;
  /** Pasos del reporte, en orden (`StepStrip`). */
  readonly howItWorks: readonly ReportStep[];
  readonly downloadQrLabel: string;
  /** Abre el QR ampliado en un modal (drawer en móvil, diálogo en escritorio) para que otro lo escanee. */
  readonly showQrLabel: string;
  /** Título del modal del QR; el subtítulo es "<credentialTitle> · <organización>". */
  readonly qrModalTitle: string;
  readonly qrBrightnessHint: string;
  /** Nombre accesible de la X que cierra el modal del QR. */
  readonly close: string;
  /** Ruta de la página del canal de reportes dentro del portal. */
  readonly pageHref: string;
  readonly backHref: string;
  readonly backLabel: string;
  /** Etiqueta del acceso desde el encabezado de la inducción. */
  readonly quickAccessLabel: string;
}

/* ------------------------------------------------------------------ */
/* Biblioteca de capacitaciones                                        */
/* ------------------------------------------------------------------ */

/** `document`: archivo publicado en el propio portal (`/docs/...`), p. ej. la guía PDF de una capacitación. */
export type TrainingResourceKind = 'video' | 'presentation' | 'link' | 'document';
/** `portal`: el recurso se sirve desde este mismo sitio. */
export type TrainingProvider = 'drive' | 'canva' | 'youtube' | 'portal' | 'other';

export interface TrainingResource {
  readonly id: string;
  readonly kind: TrainingResourceKind;
  readonly title: string;
  readonly description: string;
  readonly provider: TrainingProvider;
  readonly embedUrl?: string;
  readonly externalUrl: string;
  readonly durationLabel?: string;
  readonly tags: readonly string[];
  /** `true` mientras la URL sea un marcador: se muestra sin acciones. */
  readonly isPlaceholder?: boolean;
}

export interface TrainingCategory {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly resources: readonly TrainingResource[];
}

export type TrainingLibraryLabelKey =
  | 'open'
  | 'watch'
  | 'openExternal'
  | 'empty'
  | 'filterAll'
  | 'filterGroup'
  | 'comingSoon'
  | 'embedFallbackHint'
  | 'fullscreen'
  | 'exitFullscreen'
  | 'openInDrive';

export interface TrainingLibrary {
  readonly title: string;
  readonly intro: string;
  /** Ruta de la página de la biblioteca dentro del portal. */
  readonly pageHref: string;
  readonly categories: readonly TrainingCategory[];
  readonly labels: Readonly<Record<TrainingLibraryLabelKey, string>>;
  readonly kindLabels: Readonly<Record<TrainingResourceKind, string>>;
  readonly providerLabels: Readonly<Record<TrainingProvider, string>>;
  readonly close: string;
  /** Etiqueta del acceso desde el encabezado de la inducción. */
  readonly quickAccessLabel: string;
}

/* ------------------------------------------------------------------ */
/* Conceptos clave (canal de reportes)                                 */
/* ------------------------------------------------------------------ */

export interface SafetyConcept {
  /** Id estable en kebab-case. */
  readonly id: string;
  readonly term: string;
  readonly definition: string;
  /** Aclaración que sigue a la definición. */
  readonly detail?: string;
  readonly examples?: readonly string[];
  readonly icon: IconName;
}

export interface SafetyConceptsSection {
  readonly title: string;
  readonly intro: string;
  readonly examplesLabel: string;
  readonly items: readonly SafetyConcept[];
}

/* ------------------------------------------------------------------ */
/* Capacitación obligatoria (video → evaluación → peligros → certificado) */
/* ------------------------------------------------------------------ */

/** Pasos del flujo. Fase 2: video, evaluación y certificado; `peligros` (Fase 3) se muestra como "No aplica". */
export type CapacitacionStepId = 'video' | 'evaluacion' | 'peligros' | 'certificado';

export interface CapacitacionStep {
  readonly id: CapacitacionStepId;
  readonly title: string;
}

/** Estado visual de un paso en el stepper. `skipped`: no aplica al curso (identificación de peligros en F2). */
export type CapacitacionStepState = 'done' | 'current' | 'available' | 'locked' | 'skipped';

export interface CapacitacionLoginTexts {
  readonly title: string;
  readonly intro: string;
  readonly cedulaLabel: string;
  readonly cedulaHint: string;
  readonly codigoLabel: string;
  readonly codigoHint: string;
  /** Aviso cuando el código llegó por QR (`?empresa=`). `{codigo}` = código. */
  readonly codigoFromQr: string;
  readonly submit: string;
  readonly submitting: string;
  readonly networkError: string;
  readonly help: string;
}

export interface CapacitacionPlayerTexts {
  readonly stepperLabel: string;
  /** "Paso {n} de {total}" (lectores de pantalla). */
  readonly stepCounter: string;
  readonly stepStates: Readonly<Record<CapacitacionStepState, string>>;
  /** Etiqueta visible del paso que no aplica: "No aplica · Próximamente". */
  readonly skippedLabel: string;
  readonly play: string;
  readonly pause: string;
  readonly fullscreen: string;
  readonly exitFullscreen: string;
  /** Overlay inferior izquierdo: "{porcentaje}% visto". */
  readonly watchedOverlay: string;
  readonly progressLabel: string;
  /** "Mínimo {minimo}% para continuar". */
  readonly minimumHint: string;
  readonly completedHint: string;
  /** "Ir a la evaluación" (al completar el video). */
  readonly continueCta: string;
  /** "Ver mi certificado" (si ya aprobó la evaluación). */
  readonly certificateCta: string;
  /** "Ir a la identificación de peligros" (aprobó y falta el paso 3). */
  readonly peligrosCta: string;
  readonly seekBlocked: string;
  readonly videoError: string;
  readonly sessionExpired: string;
  readonly syncError: string;
  /** Saludo con el nombre del trabajador: "Hola, {nombre}". */
  readonly greeting: string;
  readonly logout: string;
}

export interface CapacitacionContent {
  readonly routes: {
    readonly ingresar: string;
    /** Entrada sin curso: lleva al primer curso activo de la empresa. */
    readonly inicio: string;
    /** Prefijo de `/sst/capacitacion/<cursoId>`. */
    readonly cursoBase: string;
    /** Prefijo de la verificación pública `/verificar/<codigo>`. */
    readonly verificarBase: string;
  };
  readonly steps: readonly CapacitacionStep[];
  readonly login: CapacitacionLoginTexts;
  readonly player: CapacitacionPlayerTexts;
  readonly evaluacion: CapacitacionEvaluacionTexts;
  readonly peligros: CapacitacionPeligrosTexts;
  readonly certificado: CapacitacionCertificadoTexts;
  readonly verificacion: CapacitacionVerificacionTexts;
  readonly notFound: {
    readonly title: string;
    readonly message: string;
  };
  readonly noCourses: {
    readonly title: string;
    readonly message: string;
  };
  readonly apiUnavailable: {
    readonly title: string;
    readonly message: string;
    readonly retry: string;
  };
}

/** Paso 2: evaluación (una pregunta por pantalla, resumen, confirmación y resultado). */
export interface CapacitacionEvaluacionTexts {
  readonly title: string;
  readonly loading: string;
  /** "Pregunta {n} de {total}". */
  readonly questionCounter: string;
  readonly optionsLabel: string;
  readonly previous: string;
  readonly next: string;
  readonly review: string;
  readonly answerToContinue: string;
  readonly summaryTitle: string;
  readonly summaryIntro: string;
  /** "Intento {n} de {max}". */
  readonly attemptNotice: string;
  readonly unanswered: string;
  readonly change: string;
  readonly submit: string;
  readonly confirmTitle: string;
  readonly confirmMessage: string;
  readonly confirmCancel: string;
  readonly confirmSubmit: string;
  readonly submitting: string;
  readonly draftRestored: string;
  readonly passedTitle: string;
  readonly passedMessage: string;
  /** "Obtuviste {puntaje} de {total}". */
  readonly score: string;
  readonly viewCertificate: string;
  /** Aprobó y el curso exige la identificación de peligros: el certificado sale después del paso 3. */
  readonly passedPeligrosMessage: string;
  readonly goToPeligros: string;
  readonly failedTitle: string;
  /** "Necesitas {minima} de {total} para aprobar." */
  readonly failedMessage: string;
  /** "Te quedan {n} intentos." / "Te queda 1 intento." */
  readonly attemptsLeft: string;
  readonly attemptsLeftOne: string;
  readonly retry: string;
  readonly exhaustedTitle: string;
  readonly exhaustedMessage: string;
  readonly backToVideo: string;
  readonly loadError: string;
  readonly submitError: string;
  readonly retryLoad: string;
}

/** Paso 3: identificación de peligros (GTC 45). */
export interface CapacitacionPeligrosTexts {
  readonly title: string;
  readonly intro: string;
  /** "Parte {n} de {total}". */
  readonly partCounter: string;
  readonly parts: {
    readonly lugar: string;
    readonly peligros: string;
    readonly detalle: string;
    readonly resumen: string;
  };
  readonly areaLabel: string;
  readonly areaHint: string;
  readonly actividadLabel: string;
  readonly actividadHint: string;
  readonly catalogIntro: string;
  /** "{n} seleccionados" / "1 seleccionado". */
  readonly selectedCount: string;
  readonly selectedCountOne: string;
  readonly selectAtLeastOne: string;
  readonly detalleIntro: string;
  readonly nivelLabel: string;
  readonly niveles: { readonly bajo: string; readonly medio: string; readonly alto: string };
  readonly descripcionLabel: string;
  readonly descripcionHint: string;
  readonly controlLabel: string;
  readonly controlHint: string;
  readonly optional: string;
  readonly nivelPendiente: string;
  readonly observacionesLabel: string;
  readonly observacionesHint: string;
  readonly summaryTitle: string;
  readonly summaryIntro: string;
  readonly edit: string;
  readonly previous: string;
  readonly next: string;
  readonly submit: string;
  readonly submitting: string;
  readonly confirmTitle: string;
  readonly confirmMessage: string;
  readonly confirmCancel: string;
  readonly confirmSubmit: string;
  readonly draftRestored: string;
  readonly required: string;
  readonly submitError: string;
  readonly doneTitle: string;
  readonly doneMessage: string;
  readonly viewCertificate: string;
}

/** Paso 4: vista previa y descarga del certificado. */
export interface CapacitacionCertificadoTexts {
  readonly title: string;
  readonly intro: string;
  readonly codeLabel: string;
  readonly download: string;
  readonly previewTitle: string;
  readonly previewUnavailable: string;
  readonly previewUnavailableHint: string;
  readonly verifyLink: string;
  readonly back: string;
}

/** Página pública `/verificar/[codigo]`. */
export interface CapacitacionVerificacionTexts {
  readonly title: string;
  readonly validTitle: string;
  readonly validMessage: string;
  readonly revokedTitle: string;
  readonly revokedMessage: string;
  /** "Revocado el {fecha}." */
  readonly revokedOn: string;
  readonly notFoundTitle: string;
  readonly notFoundMessage: string;
  readonly unavailableTitle: string;
  readonly unavailableMessage: string;
  readonly fields: {
    readonly nombre: string;
    readonly cedula: string;
    readonly curso: string;
    readonly empresa: string;
    readonly fecha: string;
    readonly codigo: string;
  };
}
