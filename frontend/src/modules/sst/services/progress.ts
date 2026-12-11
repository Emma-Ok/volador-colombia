import type { Activity } from '@modules/sst/domain/types';

/** Progreso global que pinta el encabezado del panel lateral (lo calcula el servidor). */
export interface ProgressSummary {
  readonly completed: number;
  readonly total: number;
  /** Entero 0–100. */
  readonly percent: number;
  readonly isComplete: boolean;
}

/** `false` si la actividad aún no está publicada (video con ID marcador): no se puede abrir. */
export function isAvailable(activity: Activity): boolean {
  return !(activity.kind === 'video' && activity.isPlaceholder);
}

/** Sustituye `{clave}` por su valor; deja intactas las claves desconocidas. */
export function formatTemplate(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replaceAll(/\{(\w+)\}/g, (match, key: string) => {
    const value = values[key];
    return value === undefined ? match : String(value);
  });
}

/** Id del elemento DOM de la fila de una actividad. */
export function activityDomId(activityId: string): string {
  return `actividad-${activityId}`;
}

/** Id del contenedor de la vista previa de un formato (destino de `aria-controls`). */
export function previewDomId(activityId: string): string {
  return `vista-previa-${activityId}`;
}

/** Id del elemento DOM del CTA de la barra inferior. */
export const DOCK_CTA_DOM_ID = 'induccion-siguiente-accion';
