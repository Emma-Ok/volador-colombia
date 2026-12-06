import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { previewDomId } from '@modules/sst/services/progress';
import { ROUTES, documents, first, gotoInduction, openTask, steps, stubExternalServices, videos, waitForInductionReady } from './fixtures';

const BLOCKING = new Set(['serious', 'critical']);

// Las entradas escalonadas animan la opacidad: sin movimiento, axe mide el contraste del estado final.
test.use({ reducedMotion: 'reduce' });

async function blockingViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return results.violations
    .filter((v) => v.impact != null && BLOCKING.has(v.impact))
    .map((v) => ({ id: v.id, impact: v.impact, help: v.help, targets: v.nodes.map((n) => n.target.join(' ')) }));
}

for (const route of ROUTES) {
  test(`sin violaciones serious/critical en ${route.path}`, async ({ page }) => {
    await stubExternalServices(page);
    await page.goto(route.path);
    if (route.path === '/sst') await waitForInductionReady(page);
    expect(await blockingViolations(page)).toEqual([]);
  });
}

test('sin violaciones serious/critical con el video abierto (hoja o detalle)', async ({ page }, testInfo) => {
  const video = first(
    videos.filter((v) => !v.isPlaceholder),
    'videos publicados',
  );
  await gotoInduction(page, `#${steps[1]?.anchor ?? ''}`);
  await openTask(page, video, testInfo);
  expect(await blockingViolations(page)).toEqual([]);
});

test('sin violaciones serious/critical con la vista previa del formato abierta', async ({ page }, testInfo) => {
  const document = first(documents, 'documentos');
  await gotoInduction(page);
  const scope = await openTask(page, document, testInfo);
  await scope.locator(`[aria-controls="${previewDomId(document.id)}"]`).click();
  await expect(page.locator(`#${previewDomId(document.id)} [data-slot="document-preview"]`)).toBeVisible();
  expect(await blockingViolations(page)).toEqual([]);
});

test('sin violaciones serious/critical con el panel lateral contraído (escritorio)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Panel contraíble solo desde 1024px');
  const { labels } = await import('./fixtures');
  await gotoInduction(page);
  await page.getByRole('button', { name: labels.sidebar.collapse }).click();
  await expect(page.locator('[data-sidebar-rail]')).toBeVisible();
  expect(await blockingViolations(page)).toEqual([]);
});

test('sin violaciones serious/critical en el resumen final', async ({ page }) => {
  const { seedProgress, trackableIds, program } = await import('./fixtures');
  await seedProgress(page, trackableIds);
  await gotoInduction(page);
  await expect(page.getByRole('region', { name: program.completion.title })).toBeVisible();
  expect(await blockingViolations(page)).toEqual([]);
});
