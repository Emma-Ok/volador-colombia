import type { Activity, InductionProgram, InductionStep } from '@modules/sst/domain/types';

export interface ProgressSummary {
  readonly completed: number;
  readonly total: number;
  /** Entero 0–100. */
  readonly percent: number;
  readonly isComplete: boolean;
}

/** Namespace de persistencia de un programa de inducción. */
export function progressNamespace(program: InductionProgram): string {
  return `sst-${program.id}`;
}

/**
 * `false` si la actividad aún no está publicada (video con ID marcador): no se puede abrir ni completar.
 */
export function isAvailable(activity: Activity): boolean {
  return !(activity.kind === 'video' && activity.isPlaceholder);
}

/**
 * Suma al progreso si no está excluida en datos y ya está publicada:
 * una actividad que el trabajador no puede hacer no le impide terminar la inducción.
 */
export function countsTowardProgress(activity: Activity): boolean {
  return activity.countsTowardProgress !== false && isAvailable(activity);
}

function trackableIdsOf(activities: readonly Activity[]): string[] {
  return activities.filter(countsTowardProgress).map((a) => a.id);
}

/** Ids de todas las actividades que suman al progreso, en orden de aparición y sin duplicados. */
export function getTrackableIds(program: InductionProgram): string[] {
  return [...new Set(program.steps.flatMap((s) => trackableIdsOf(s.activities)))];
}

function summarize(trackableIds: readonly string[], completedIds: readonly string[]): ProgressSummary {
  const done = new Set(completedIds);
  const total = trackableIds.length;
  const completed = trackableIds.filter((id) => done.has(id)).length;
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
  return { completed, total, percent, isComplete: total > 0 && completed === total };
}

/** Resumen del programa. Ignora ids desconocidos o de actividades que no cuentan. */
export function computeProgress(program: InductionProgram, completedIds: readonly string[]): ProgressSummary {
  return summarize(getTrackableIds(program), completedIds);
}

export function computeStepProgress(step: InductionStep, completedIds: readonly string[]): ProgressSummary {
  return summarize([...new Set(trackableIdsOf(step.activities))], completedIds);
}

/** Sustituye `{clave}` por su valor; deja intactas las claves desconocidas. */
export function formatTemplate(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = values[key];
    return value === undefined ? match : String(value);
  });
}

/** Primera actividad del paso que suma al progreso y aún no está completada. */
export function findNextPendingInStep(step: InductionStep, completedIds: readonly string[]): Activity | undefined {
  const done = new Set(completedIds);
  return step.activities.find((a) => countsTowardProgress(a) && !done.has(a.id));
}

/** Primer paso (en orden) con actividades pendientes, o `undefined` si todo está completo. */
export function findFirstStepWithPending(
  program: InductionProgram,
  completedIds: readonly string[],
): InductionStep | undefined {
  return program.steps.find((s) => findNextPendingInStep(s, completedIds) !== undefined);
}

export function findStepByAnchor(program: InductionProgram, anchor: string): InductionStep | undefined {
  return program.steps.find((s) => s.anchor === anchor);
}

export function findActivity(program: InductionProgram, id: string): Activity | undefined {
  return program.steps.flatMap((s) => s.activities).find((a) => a.id === id);
}

/** Acción principal de la barra inferior según el estado. */
export type DockAction =
  | { readonly kind: 'continue'; readonly activity: Activity }
  | { readonly kind: 'step'; readonly step: InductionStep }
  | { readonly kind: 'summary' }
  | { readonly kind: 'back'; readonly step: InductionStep };

/**
 * Siguiente acción evidente:
 * 1. En el resumen → volver a los pasos.
 * 2. Pendiente en el paso actual → continuar con ella.
 * 3. Pendiente en otro paso → ir al siguiente paso con pendientes (después del actual, luego desde el inicio).
 * 4. Todo completo → ver el resumen final.
 */
export function computeDockAction(
  program: InductionProgram,
  completedIds: readonly string[],
  activeStep: InductionStep,
  view: 'step' | 'summary',
): DockAction {
  if (view === 'summary') return { kind: 'back', step: activeStep };
  const next = findNextPendingInStep(activeStep, completedIds);
  if (next) return { kind: 'continue', activity: next };
  const index = program.steps.indexOf(activeStep);
  const ordered = [...program.steps.slice(index + 1), ...program.steps.slice(0, index)];
  const step = ordered.find((s) => findNextPendingInStep(s, completedIds) !== undefined);
  return step ? { kind: 'step', step } : { kind: 'summary' };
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
