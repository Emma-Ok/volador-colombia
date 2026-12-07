import type { IconName } from '@core/ui/icons/iconNames';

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
