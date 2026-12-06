/**
 * Borrador de un formato digital en `sessionStorage` (sobrevive a una recarga o a perder la señal, no al cierre de
 * la pestaña). Por actividad. Solo las respuestas y el paso: la firma no se guarda (se vuelve a trazar).
 * Tolerante a SSR (sin `window`), a modo privado (storage que lanza) y a JSON corrupto.
 */

export interface FormatoDraft {
  readonly datos: Readonly<Record<string, unknown>>;
  readonly paso: number;
}

const PREFIJO = 'volador:sst:formato:v1:';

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

export function leerBorradorFormato(actividadId: string): FormatoDraft | null {
  try {
    const raw = storage()?.getItem(PREFIJO + actividadId);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!isObject(value) || !isObject(value['datos']) || typeof value['paso'] !== 'number') return null;
    return { datos: value['datos'], paso: Math.max(0, Math.floor(value['paso'])) };
  } catch {
    return null;
  }
}

export function guardarBorradorFormato(actividadId: string, draft: FormatoDraft): void {
  try {
    storage()?.setItem(PREFIJO + actividadId, JSON.stringify(draft));
  } catch {
    // Sin espacio o modo privado: el borrador es una ayuda, no un requisito.
  }
}

export function borrarBorradorFormato(actividadId: string): void {
  try {
    storage()?.removeItem(PREFIJO + actividadId);
  } catch {
    // Igual que arriba.
  }
}
