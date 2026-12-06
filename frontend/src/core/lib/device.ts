/** Señales del navegador que necesita `canEmbedPdf` (se pasan desde `navigator`; la función es pura). */
export interface PdfEmbedEnvironment {
  readonly userAgent: string;
  /** iPadOS se anuncia como Mac de escritorio: se distingue por la pantalla táctil. */
  readonly maxTouchPoints?: number;
  /** `navigator.pdfViewerEnabled` (no existe en navegadores antiguos). */
  readonly pdfViewerEnabled?: boolean;
}

const MOBILE_UA = /\b(Android|iPhone|iPad|iPod)\b/i;
const MAC_UA = /\bMacintosh\b/i;

/** `true` en iOS, iPadOS y Android, por su agente de usuario. */
export function isMobileOs({ userAgent, maxTouchPoints = 0 }: PdfEmbedEnvironment): boolean {
  if (MOBILE_UA.test(userAgent)) return true;
  return MAC_UA.test(userAgent) && maxTouchPoints > 1;
}

/**
 * `true` si el navegador puede mostrar un PDF dentro de un `<iframe>`.
 * iOS/Android no tienen visor embebido (Android descarga el archivo; iOS muestra solo la primera página),
 * y un navegador que declare `pdfViewerEnabled === false` tampoco.
 */
export function canEmbedPdf(env: PdfEmbedEnvironment): boolean {
  if (isMobileOs(env)) return false;
  return env.pdfViewerEnabled !== false;
}
