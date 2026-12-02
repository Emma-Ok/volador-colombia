import type { InductionStep } from '@modules/sst/domain/types';
import { computeStepProgress } from '@modules/sst/services/progress';

export interface ExpandedSectionsInput {
  readonly steps: readonly InductionStep[];
  readonly completedIds: readonly string[];
  readonly activeStepId: string;
  /** Preferencias guardadas (sección → abierta). Mandan sobre los defectos, salvo en la sección activa. */
  readonly stored: Readonly<Record<string, boolean>>;
  /** Filas que caben abiertas en la lista sin scroll (0 en móvil: una cosa a la vez). */
  readonly rowBudget: number;
}

/**
 * Estado inicial de las secciones plegables (función pura):
 * 1. La sección activa siempre abierta (nunca se esconde lo que el trabajador vino a hacer).
 * 2. Lo guardado por el trabajador se respeta.
 * 3. Sin preferencia: las completas al 100% se pliegan; las que tienen pendientes se abren, en orden, mientras
 *    sus filas quepan en `rowBudget` (descontando primero las de la sección activa).
 */
export function resolveExpandedSections({
  steps,
  completedIds,
  activeStepId,
  stored,
  rowBudget,
}: ExpandedSectionsInput): Record<string, boolean> {
  const active = steps.find((s) => s.id === activeStepId);
  let budget = rowBudget - (active?.activities.length ?? 0);
  const result: Record<string, boolean> = {};
  for (const step of steps) {
    if (step.id === activeStepId) {
      result[step.id] = true;
      continue;
    }
    const saved = stored[step.id];
    if (saved !== undefined) {
      result[step.id] = saved;
      continue;
    }
    const progress = computeStepProgress(step, completedIds);
    const fits = !progress.isComplete && step.activities.length <= budget;
    if (fits) budget -= step.activities.length;
    result[step.id] = fits;
  }
  return result;
}

/** Filas que caben en una lista de `height` px con `headers` encabezados de sección. */
export function rowBudgetFor(height: number, headers: number, rowPx = 44, headerPx = 40): number {
  return Math.max(0, Math.floor((height - headers * headerPx) / rowPx));
}
