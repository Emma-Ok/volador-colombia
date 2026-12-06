/**
 * Borrador de la evaluación en `sessionStorage` (sobrevive a una recarga, no al cierre de la pestaña).
 * Es por intento: la clave incluye `intentoId`, así un intento nuevo nunca hereda respuestas de otro.
 * Tolerante a SSR (sin `window`), a modo privado (storage que lanza) y a JSON corrupto.
 * Solo guarda qué opción eligió el trabajador; la calificación la hace el servidor.
 */
export interface EvaluacionDraft {
  /** preguntaId → opcionId. */
  readonly respuestas: Readonly<Record<string, string>>;
  /** Pregunta en pantalla (índice 0-based) o `null` si estaba en el resumen. */
  readonly indice: number | null;
}

const PREFIJO = 'volador:sst:evaluacion:v1:';

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function isRecordOfStrings(value: unknown): value is Record<string, string> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((v) => typeof v === 'string')
  );
}

export function loadDraft(intentoId: string): EvaluacionDraft | null {
  const raw = storage()?.getItem(PREFIJO + intentoId);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const respuestas: unknown = 'respuestas' in parsed ? parsed.respuestas : undefined;
    const indice: unknown = 'indice' in parsed ? parsed.indice : undefined;
    if (!isRecordOfStrings(respuestas)) return null;
    return { respuestas, indice: typeof indice === 'number' && Number.isInteger(indice) && indice >= 0 ? indice : null };
  } catch {
    return null;
  }
}

export function saveDraft(intentoId: string, draft: EvaluacionDraft): void {
  try {
    storage()?.setItem(PREFIJO + intentoId, JSON.stringify(draft));
  } catch {
    // Cuota llena o modo privado: el borrador es una ayuda, no un requisito.
  }
}

export function clearDraft(intentoId: string): void {
  try {
    storage()?.removeItem(PREFIJO + intentoId);
  } catch {
    // Sin storage disponible: nada que borrar.
  }
}
