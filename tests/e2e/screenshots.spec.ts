import { join } from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import {
  ROUTES,
  first,
  gotoInduction,
  openTask,
  seedProgress,
  steps,
  stubExternalServices,
  trackableIds,
  videos,
  waitForInductionReady,
} from './fixtures';

/**
 * Capturas para revisión humana (no son snapshots comparados).
 * Salida: tests/e2e/__screenshots__/<proyecto>/<nombre>.png
 */
async function shoot(page: Page, testInfo: TestInfo, name: string, fullPage = true): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: join(testInfo.project.testDir, '__screenshots__', testInfo.project.name, `${name}.png`),
    fullPage,
    animations: 'disabled',
  });
}

for (const route of ROUTES.filter((r) => r.path !== '/sst')) {
  test(`captura ${route.path}`, async ({ page }, testInfo) => {
    await stubExternalServices(page);
    await page.goto(route.path);
    await shoot(page, testInfo, route.slug);
  });
}

/** Progreso de ejemplo: paso 1 completo y la presentación vista. */
const partial = trackableIds.slice(0, 5);

for (const step of steps) {
  test(`captura paso ${step.anchor}`, async ({ page }, testInfo) => {
    await seedProgress(page, partial);
    await gotoInduction(page, `#${step.anchor}`);
    await shoot(page, testInfo, `sst-paso-${step.order}-${step.anchor}`);
  });
}

test('captura de la tarea abierta (hoja en móvil, detalle en escritorio)', async ({ page }, testInfo) => {
  const video = first(
    videos.filter((v) => !v.isPlaceholder),
    'videos publicados',
  );
  await seedProgress(page, partial);
  await gotoInduction(page, `#${steps[1]?.anchor ?? ''}`);
  await openTask(page, video, testInfo);
  await page.waitForTimeout(400);
  await shoot(page, testInfo, 'sst-tarea-abierta', false);
});

test('captura de la vista previa de un formato (respaldo)', async ({ page }, testInfo) => {
  const { documents } = await import('./fixtures');
  const { previewDomId } = await import('@modules/sst/services/progress');
  const document = first(documents, 'documentos');
  await gotoInduction(page);
  const scope = await openTask(page, document, testInfo);
  await scope.locator(`[aria-controls="${previewDomId(document.id)}"]`).click();
  await page.locator(`#${previewDomId(document.id)} [data-slot="document-preview"]`).waitFor();
  await page.waitForTimeout(400);
  await shoot(page, testInfo, 'sst-vista-previa', false);
});

test('captura del panel lateral contraído (escritorio)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Panel contraíble solo desde 1024px');
  const { labels } = await import('./fixtures');
  await seedProgress(page, partial);
  await gotoInduction(page, `#${steps[1]?.anchor ?? ''}`);
  await page.getByRole('button', { name: labels.sidebar.collapse }).click();
  await page.locator('[data-sidebar-rail]').waitFor();
  await page.waitForTimeout(400);
  await shoot(page, testInfo, 'sst-sidebar-colapsado', false);
});

test('captura del resumen final', async ({ page }, testInfo) => {
  await seedProgress(page, trackableIds);
  await stubExternalServices(page);
  await page.goto('/sst');
  await waitForInductionReady(page);
  await page.waitForTimeout(400);
  await shoot(page, testInfo, 'sst-resumen');
});

test('captura del modal del QR', async ({ page }, testInfo) => {
  const { channel } = await import('./fixtures');
  await page.goto(channel.pageHref);
  await page.locator('[data-report-card]').getByRole('button', { name: channel.showQrLabel }).click();
  const qr = page.getByRole('dialog', { name: channel.qrModalTitle }).getByRole('img', { name: channel.qrAlt });
  await expect.poll(() => qr.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  await page.waitForTimeout(600);
  await shoot(page, testInfo, 'reportes-qr-modal', false);
});

test('captura de la primera pantalla de reportes (sin scroll)', async ({ page }, testInfo) => {
  const { channel } = await import('./fixtures');
  await page.goto(channel.pageHref);
  if (testInfo.project.name === 'desktop') {
    const qr = page.getByRole('img', { name: channel.qrAlt });
    await expect.poll(() => qr.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  }
  await shoot(page, testInfo, 'sst-reportes-primera-pantalla', false);
});

test('captura del visor de capacitaciones', async ({ page }, testInfo) => {
  const { library, trainingResources } = await import('./fixtures');
  const resource = first(
    trainingResources.filter((r) => r.embedUrl !== undefined && !r.isPlaceholder),
    'recursos con visor',
  );
  await stubExternalServices(page);
  await page.goto(library.pageHref);
  await page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: resource.title, exact: true }) })
    .getByRole('button', { name: resource.kind === 'video' ? library.labels.watch : library.labels.open, exact: true })
    .click();
  await page.getByRole('dialog', { name: resource.title }).waitFor();
  await page.waitForTimeout(400);
  await shoot(page, testInfo, 'sst-capacitaciones-visor', false);
});
