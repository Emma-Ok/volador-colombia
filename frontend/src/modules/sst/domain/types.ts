import type { IconName } from '@core/ui/icons/iconNames';
import type { EstadoRequisito, EstadoVacuna, RequisitoContratista } from '@volador/shared/reglas';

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
  readonly estadosVacuna: Readonly<Record<EstadoVacuna, string>>;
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

export interface CapacitacionLoginTexts {
  readonly title: string;
  readonly intro: string;
  readonly cedulaLabel: string;
  readonly cedulaHint: string;
  /** Fecha de expedición (segundo factor): tres listas día / mes / año. */
  readonly fechaLabel: string;
  readonly fechaHint: string;
  readonly fechaIncompleta: string;
  readonly fechaInvalida: string;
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
  readonly seekBlocked: string;
  readonly videoError: string;
  /** Botón tras un error del video: vuelve a conectar la fuente y retoma en lo más lejano visto. */
  readonly retry: string;
  /** Reproduciendo pero esperando datos (señal lenta). */
  readonly buffering: string;
  readonly sessionExpired: string;
  readonly syncError: string;
}

export interface CapacitacionContent {
  readonly routes: {
    readonly ingresar: string;
    /** Entrada del recorrido: lleva a la siguiente actividad (o al certificado). */
    readonly inicio: string;
    /** Prefijo de `/sst/actividad/<actividadId>`. */
    readonly actividadBase: string;
    readonly certificado: string;
    /** Prefijo de la verificación pública `/verificar/<codigo>`. */
    readonly verificarBase: string;
    /** Rutas de la capacitación por curso (F1–F3), redirigidas con 301 al recorrido. */
    readonly legacyBase: string;
    /** Recorrido de contratistas y visitantes (0012): mismo shell sobre `/api/contratistas`. */
    readonly contratistas: {
      readonly inicio: string;
      readonly actividadBase: string;
      readonly certificado: string;
    };
  };
  readonly login: CapacitacionLoginTexts;
  readonly player: CapacitacionPlayerTexts;
  readonly evaluacion: CapacitacionEvaluacionTexts;
  readonly peligros: CapacitacionPeligrosTexts;
  readonly formato: CapacitacionFormatoTexts;
  readonly certificado: CapacitacionCertificadoTexts;
  readonly verificacion: CapacitacionVerificacionTexts;
  readonly notFound: {
    readonly title: string;
    readonly message: string;
  };
  readonly noProgram: {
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
  /** Tipos de pregunta (SST-FOR-093): indicación de cuántas marcar. */
  readonly answerToContinueMany: string;
  /** "Selecciona {n}." */
  readonly selectN: string;
  readonly selectMany: string;
  /** "{n} de {total} elegidas". */
  readonly selectedCount: string;
  readonly openLabel: string;
  readonly openPlaceholder: string;
  readonly answerToContinueOpen: string;
  /** Pregunta que no cuenta en la nota automática. */
  readonly notGraded: string;
  /** "Nota: {nota} / 10". */
  readonly grade: string;
  readonly desempenoLabel: string;
  readonly desempenos: Readonly<Record<'insatisfactorio' | 'bueno' | 'alto', string>>;
  /** "{n} respuestas quedan para revisión del responsable SST." */
  readonly pendingReview: string;
  readonly pendingReviewOne: string;
}

/** Paso 3: identificación de peligros (GTC 45). */
/** Formato digital (TH-FOR-011, SST-FOR-057): diligenciar por pasos, firmar y enviar. */
export interface CapacitacionFormatoTexts {
  /** "Paso {n} de {total}". */
  readonly stepCounter: string;
  readonly signatureStep: string;
  readonly signatureIntro: string;
  /** Aviso de los campos tomados del registro (bloqueados). */
  readonly locked: string;
  readonly noAnswer: string;
  readonly yes: string;
  readonly no: string;
  readonly readLegal: string;
  readonly hideLegal: string;
  readonly next: string;
  readonly previous: string;
  readonly fixErrors: string;
  readonly errors: {
    readonly obligatorio: string;
    readonly invalido: string;
    readonly cual_obligatorio: string;
    readonly muy_largo: string;
    /** "{min}" y "{max}". */
    readonly fuera_de_rango: string;
  };
  readonly cualFallback: string;
  readonly signatureLabel: string;
  readonly signatureHint: string;
  readonly clearSignature: string;
  readonly signatureRequired: string;
  /** Al girar el teléfono no se pudo conservar la firma (raro: el navegador no permitió copiarla). */
  readonly signatureLost: string;
  readonly preview: string;
  readonly previewing: string;
  readonly previewError: string;
  readonly send: string;
  readonly sending: string;
  readonly sendNotice: string;
  /** Formatos sin firma (la encuesta sociodemográfica). */
  readonly sendNoticeUnsigned: string;
  /** Campo propuesto desde otro formato ya enviado (editable). */
  readonly suggested: string;
  /** Campos calculados (edad, IMC, antigüedad). */
  readonly calculated: string;
  readonly calculatedPending: string;
  /** Lista de fechas (hijos). `{max}`, `{n}`. */
  readonly addDate: string;
  readonly maxDates: string;
  readonly dateItem: string;
  readonly removeDate: string;
  readonly sendError: string;
  readonly sentTitle: string;
  /** "{fecha}". */
  readonly sentMessage: string;
  readonly sentToast: string;
  readonly viewSent: string;
  readonly hashLabel: string;
  readonly answersTitle: string;
  readonly empty: string;
  readonly blankDownload: string;
  readonly blankHint: string;
  readonly draftRestored: string;
  readonly networkError: string;
}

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
  /** Certificado de ingreso de contratistas cuya vigencia terminó. */
  readonly expiredTitle: string;
  readonly expiredMessage: string;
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
    readonly venceEl: string;
    readonly empresaContratista: string;
  };
}
