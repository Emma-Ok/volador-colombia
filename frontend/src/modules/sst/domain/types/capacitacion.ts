import type { Audiencia } from '@volador/shared/reglas';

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
    /** Bandeja de la persona: recordatorios y vencimiento del certificado. */
    readonly avisos: string;
    /** Prefijo de la verificación pública `/verificar/<codigo>`. */
    readonly verificarBase: string;
    /** Rutas de la capacitación por curso (F1–F3), redirigidas con 301 al recorrido. */
    readonly legacyBase: string;
    /** Recorrido de contratistas y visitantes (0012): mismo shell sobre `/api/contratistas`. */
    readonly contratistas: {
      readonly inicio: string;
      readonly actividadBase: string;
      readonly certificado: string;
      readonly avisos: string;
    };
    /** Recorrido de la inducción de trabajadores y contratistas (0040): mismo shell sobre `/api/induccion`. */
    readonly induccion: {
      readonly inicio: string;
      readonly actividadBase: string;
      readonly certificado: string;
      readonly avisos: string;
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
  /** Sección de la otra audiencia (403 `audiencia_no_permitida`), por la audiencia de la sección pedida. */
  readonly otraAudiencia: Readonly<Record<Audiencia, { readonly metaTitle: string; readonly title: string; readonly message: string }>> & {
    readonly volver: string;
    readonly cambiarCuenta: string;
    readonly saliendo: string;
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
  /** "Necesitas {minima} de {total} para aprobar. Revisa el video…" (todas las evaluaciones van después de un video). */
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
  /** Grupos con la misma cantidad: "Elige {n} de cada grupo." */
  readonly selectPerGroup: string;
  /** Grupos con cantidades distintas: "Elige en cada grupo lo que indica." */
  readonly selectPerGroupMixed: string;
  /** Leyenda de un grupo con su cantidad: "Elige {n}". */
  readonly selectInGroup: string;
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
  /** Puntaje con preguntas para revisar: "Obtuviste {puntaje} de {total} ({n} para revisar)". */
  readonly scoreWithReview: string;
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
  /** Firma escrita: enlace que abre el nombre, etiquetas, aviso si no coincide ("{nombre}") y casilla. */
  readonly typedSignature: {
    readonly link: string;
    readonly useDrawing: string;
    readonly nameLabel: string;
    readonly mismatch: string;
    readonly accept: string;
    readonly preview: string;
    readonly required: string;
  };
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
