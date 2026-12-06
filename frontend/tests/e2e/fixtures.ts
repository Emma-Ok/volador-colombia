import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import { progressStorageKey } from '@core/persistence/LocalStorageProgressRepository';
import type {
  Activity,
  DocumentActivity,
  FormActivity,
  InductionProgram,
  InductionStep,
  PresentationActivity,
  SafetyConceptsSection,
  TrainingLibrary,
  TrainingResource,
  UnsafeReportChannel,
  VideoActivity,
} from '@modules/sst/domain/types';
import { cobrascoInduction } from '@modules/sst/data/cobrasco.data';
import { unsafeReportChannel } from '@modules/sst/data/reports.data';
import { safetyConcepts } from '@modules/sst/data/concepts.data';
import { sstQuickLinks } from '@modules/sst/data/navigation.data';
import { sstTrainingLibrary } from '@modules/sst/data/trainings.data';
import {
  DOCK_CTA_DOM_ID,
  activityDomId,
  formatTemplate,
  getTrackableIds,
  isAvailable,
  progressNamespace,
} from '@modules/sst/services/progress';

/** Todo lo que verifican las pruebas sale de los datos: nada de textos ni ids a mano. */
export const program: InductionProgram = cobrascoInduction;
export const labels = program.labels;
export const channel: UnsafeReportChannel = unsafeReportChannel;
export const library: TrainingLibrary = sstTrainingLibrary;
export const quickLinks = sstQuickLinks;
export const concepts: SafetyConceptsSection = safetyConcepts;
export const trainingResources: readonly TrainingResource[] = library.categories.flatMap((c) => c.resources);
export const trackableIds = getTrackableIds(program);
export const storageKey = progressStorageKey(progressNamespace(program));

const activities: readonly Activity[] = program.steps.flatMap((s) => s.activities);
export const documents = activities.filter((a): a is DocumentActivity => a.kind === 'document');
export const videos = activities.filter((a): a is VideoActivity => a.kind === 'video');
export const presentations = activities.filter((a): a is PresentationActivity => a.kind === 'presentation');
export const forms = activities.filter((a): a is FormActivity => a.kind === 'form');
export const availableActivities = activities.filter(isAvailable);
export const steps: readonly InductionStep[] = program.steps;

/** Ids publicados de un paso (los que se pueden completar). */
export function stepIds(step: InductionStep): string[] {
  return step.activities.filter(isAvailable).map((a) => a.id);
}

export const ROUTES = [
  { path: '/', slug: 'hub' },
  { path: '/sst', slug: 'sst' },
  { path: channel.pageHref, slug: 'sst-reportes' },
  { path: library.pageHref, slug: 'sst-capacitaciones' },
] as const;

export function progressText(completed: number): string {
  return formatTemplate(labels.progressTemplate, { completed, total: trackableIds.length });
}

export function first<T>(items: readonly T[], what: string): T {
  const item = items[0];
  if (item === undefined) throw new Error(`Los datos no contienen ${what}`);
  return item;
}

const EXTERNAL_SERVICES =
  /^https:\/\/(drive\.google\.com|docs\.google\.com|forms\.gle|www\.canva\.com|view\.officeapps\.live\.com)\//;

/** Bloquea servicios externos (Drive/Forms/Canva/visor de Office) para que las pruebas sean deterministas y offline. */
export async function stubExternalServices(page: Page): Promise<void> {
  await page.context().route(EXTERNAL_SERVICES, (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>stub</title>' }),
  );
}

/** Espera a que la isla de inducción haya hidratado, cargado el progreso y aplicado el estado de las secciones. */
export async function waitForInductionReady(page: Page): Promise<void> {
  await expect(page.locator('[data-status="ready"][data-sections="ready"]')).toBeAttached();
}

/** Botón que pliega/despliega la sección de un paso (`aria-expanded`). */
export function sectionTrigger(page: Page, step: InductionStep): Locator {
  return page.locator(`[data-step-panel="${step.anchor}"] h2 button`);
}

/** Barra Anterior / Siguiente (en escritorio, pie del detalle; en móvil, dentro de la hoja). */
export function activityNav(page: Page): Locator {
  return page.getByRole('navigation', { name: labels.navigation.regionLabel });
}

/** Proyecto desktop (≥1024px): vista de dos paneles. Mobile: hoja inferior. */
export function isDesktop(testInfo: TestInfo): boolean {
  return testInfo.project.name === 'desktop';
}

/** Precarga progreso guardado antes de abrir la página. */
export async function seedProgress(page: Page, completedIds: readonly string[]): Promise<void> {
  const snapshot = JSON.stringify({ completedIds, updatedAt: new Date().toISOString() });
  await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [storageKey, snapshot] as const);
}

export async function gotoInduction(page: Page, hash = ''): Promise<void> {
  await stubExternalServices(page);
  await page.goto(`/sst${hash}`);
  await waitForInductionReady(page);
}

/** Fila (`TaskRow`) de una actividad. */
export function taskRow(page: Page, activity: Activity): Locator {
  return page.locator(`#${activityDomId(activity.id)}`);
}

/** Selector de pasos (`StepRail`). */
export function stepRail(page: Page): Locator {
  return page.getByRole('navigation', { name: labels.stepsNavLabel });
}

/**
 * Selector de un paso: segmento del `StepRail` en móvil o encabezado de grupo de la barra lateral en escritorio
 * (solo uno es visible por viewport; ambos se llaman "Paso N: …").
 */
export function railStep(page: Page, step: InductionStep): Locator {
  return page.getByRole('button', { name: new RegExp(`^${labels.stepLabel} ${step.order}:`) });
}

/** Paso activo: su segmento tiene `aria-current="step"`. */
export async function expectActiveStep(page: Page, step: InductionStep): Promise<void> {
  await expect(railStep(page, step)).toHaveAttribute('aria-current', 'step');
  await expect(page).toHaveURL(new RegExp(`#${step.anchor}$`));
}

/** CTA de la barra de acción inferior. */
export function dockCta(page: Page): Locator {
  return page.locator(`#${DOCK_CTA_DOM_ID}`);
}

/** Abre una tarea: en móvil devuelve la hoja (dialog); en escritorio, el panel de detalle. */
export async function openTask(page: Page, activity: Activity, testInfo: TestInfo): Promise<Locator> {
  await taskRow(page, activity).click();
  const scope = isDesktop(testInfo)
    ? page.getByRole('region', { name: labels.detailRegionLabel })
    : page.getByRole('dialog', { name: activity.title });
  await expect(scope).toBeVisible();
  if (isDesktop(testInfo)) await expect(scope.getByRole('heading', { name: activity.title })).toBeVisible();
  return scope;
}

/** Botón de confirmación de una tarea ("Marcar como firmado", "Marcar como visto"…). */
export function confirmButton(scope: Locator, activity: Activity): Locator {
  return scope.getByRole('button', { name: labels.confirm[activity.kind], exact: true });
}

/** Barra de progreso del encabezado (único `progressbar` accesible de la página). */
export function progressBar(page: Page): Locator {
  return page.getByRole('progressbar', { name: labels.progressAriaLabel });
}

/** El progreso global se anuncia en el `aria-valuetext` del progressbar ("N de 10 actividades completadas"). */
export async function expectProgress(page: Page, completed: number): Promise<void> {
  await expect(progressBar(page)).toHaveAttribute('aria-valuetext', progressText(completed));
}
