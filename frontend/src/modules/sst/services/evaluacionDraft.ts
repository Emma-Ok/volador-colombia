/**
 * Borrador de la evaluación en `sessionStorage` (sobrevive a una recarga, no al cierre de la pestaña).
 * Es por intento: la clave incluye `intentoId`, así un intento nuevo nunca hereda respuestas de otro.
 * Tolerante a SSR (sin `window`), a modo privado (storage que lanza) y a JSON corrupto.
 * Solo guarda qué marcó o escribió el trabajador; la calificación la hace el servidor.
 */
import type { RespuestaUi } from '@modules/sst/lib/evaluacion';

export interface EvaluacionDraft {
  /** preguntaId → respuesta (opciones, grupos o texto, según el tipo). */
  readonly respuestas: Readonly<Record<string, RespuestaUi>>;
  /** Pregunta en pantalla (índice 0-based) o `null` si estaba en el resumen. */
  readonly indice: number | null;
}

// v2 (0009): respuestas por tipo de pregunta. Los borradores v1 (una opción) se ignoran.
const PREFIJO = 'volador:sst:evaluacion:v2:';

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

function isRespuesta(value: unknown): value is RespuestaUi {
  if (!isObject(value)) return false;
  const { opcionIds, grupos, texto } = value;
  return (
    (opcionIds === undefined || isStringArray(opcionIds)) &&
    (grupos === undefined || (isObject(grupos) && Object.values(grupos).every(isStringArray))) &&
    (texto === undefined || typeof texto === 'string')
  );
}

function isRespuestas(value: unknown): value is Record<string, RespuestaUi> {
  return isObject(value) && Object.values(value).every(isRespuesta);
}

export function loadDraft(intentoId: string): EvaluacionDraft | null {
  const raw = storage()?.getItem(PREFIJO + intentoId);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const respuestas: unknown = 'respuestas' in parsed ? parsed.respuestas : undefined;
    const indice: unknown = 'indice' in parsed ? parsed.indice : undefined;
    if (!isRespuestas(respuestas)) return null;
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
