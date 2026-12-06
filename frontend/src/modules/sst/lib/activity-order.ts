import type { Activity, InductionProgram } from '@modules/sst/domain/types';
import { isAvailable } from '@modules/sst/services/progress';

/** Vecinos de una actividad en el recorrido lineal de la inducción. */
export interface AdjacentActivities {
  readonly prev?: Activity;
  readonly next?: Activity;
  /** Posición 0-based en el recorrido (`-1` si la actividad no está en él). */
  readonly index: number;
  readonly total: number;
}

/**
 * Recorrido lineal de la inducción: actividades publicadas en el orden de `cobrasco.data.ts` (paso por paso).
 * Las no publicadas quedan fuera: no se pueden abrir, así que tampoco se navega a ellas.
 */
export function getActivityOrder(program: InductionProgram): readonly Activity[] {
  return program.steps.flatMap((step) => step.activities.filter(isAvailable));
}

/** Anterior y siguiente de `id` dentro de `order` (función pura). */
export function getAdjacent(order: readonly Activity[], id: string): AdjacentActivities {
  const index = order.findIndex((a) => a.id === id);
  if (index === -1) return { index, total: order.length };
  const prev = order[index - 1];
  const next = order[index + 1];
  return {
    index,
    total: order.length,
    ...(prev === undefined ? {} : { prev }),
    ...(next === undefined ? {} : { next }),
  };
}
