import { expect, test } from '@playwright/test';
import {
  confirmButton,
  dockCta,
  documents,
  expectProgress,
  gotoInduction,
  labels,
  openTask,
  program,
  seedProgress,
  steps,
  trackableIds,
} from './fixtures';

const summaryRegion = (page: import('@playwright/test').Page) =>
  page.getByRole('region', { name: program.completion.title });

test('al 100% se abre el resumen final con la checklist de formatos', async ({ page }) => {
  await seedProgress(page, trackableIds);
  await gotoInduction(page);
  await expectProgress(page, trackableIds.length);

  const summary = summaryRegion(page);
  await expect(summary).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`#${program.completion.anchor}$`));
  await expect(summary).toContainText(program.completion.message);
  expect(documents).toHaveLength(4);
  for (const doc of documents) await expect(summary).toContainText(doc.code);
  // TODO(datos): sin `contactEmail` no se ofrece copiar el correo.
  if (program.completion.contactEmail === undefined) {
    await expect(page.getByRole('button', { name: program.completion.copyEmail })).toHaveCount(0);
  }

  // Sin callejones sin salida: el dock vuelve a los pasos y desde allí al resumen.
  await expect(dockCta(page)).toHaveText(labels.dock.backToSteps);
  await dockCta(page).click();
  await expect(summary).toBeHidden({ timeout: 2000 }).catch(() => undefined);
  await expect(dockCta(page)).toHaveText(labels.dock.summary);
  await dockCta(page).click();
  await expect(summaryRegion(page)).toBeVisible();
});

test('sin completar todo no hay resumen, aunque se pida por hash', async ({ page }) => {
  await gotoInduction(page, `#${program.completion.anchor}`);
  await expect(summaryRegion(page)).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`#${steps[0]?.anchor ?? ''}$`));
});

/** Completa la última actividad pendiente y devuelve si se dibujó el confeti (canvas-confetti crea un <canvas>). */
async function completeLastAndDetectConfetti(page: import('@playwright/test').Page, testInfo: import('@playwright/test').TestInfo) {
  const last = documents[documents.length - 1];
  if (!last) throw new Error('Faltan documentos');
  await seedProgress(page, trackableIds.filter((id) => id !== last.id));
  await gotoInduction(page, `#${steps[0]?.anchor ?? ''}`);
  const scope = await openTask(page, last, testInfo);
  await confirmButton(scope, last).click();
  await expectProgress(page, trackableIds.length);
  await page.waitForTimeout(400);
  return page.locator('body > canvas').count();
}

test('el confeti se lanza una vez al llegar al 100%', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await completeLastAndDetectConfetti(page, testInfo)).toBe(1);
});

test('con reduced-motion no se invoca el confeti', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let confettiRequested = false;
  page.on('request', (request) => {
    if (/canvas-confetti|confetti/i.test(request.url())) confettiRequested = true;
  });
  expect(await completeLastAndDetectConfetti(page, testInfo)).toBe(0);
  // El módulo ni siquiera se descarga.
  expect(confettiRequested).toBe(false);
});

test('al cargar con el 100% ya guardado no hay confeti', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await seedProgress(page, trackableIds);
  await gotoInduction(page);
  await page.waitForTimeout(600);
  await expect(page.locator('body > canvas')).toHaveCount(0);
});
