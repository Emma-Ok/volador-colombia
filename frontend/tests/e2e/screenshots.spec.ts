import { join } from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { ROUTES, first, stubExternalServices } from './fixtures';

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

for (const route of ROUTES) {
  test(`captura ${route.path}`, async ({ page }, testInfo) => {
    await stubExternalServices(page);
    await page.goto(route.path);
    await shoot(page, testInfo, route.slug);
  });
}

test('captura del modal del QR', async ({ page }, testInfo) => {
  const { channel, simularCanalReportes } = await import('./fixtures');
  await simularCanalReportes(page);
  await page.goto(channel.pageHref);
  await page.locator('[data-report-card]').getByRole('button', { name: channel.showQrLabel }).click();
  const qr = page.getByRole('dialog', { name: channel.qrModalTitle }).getByRole('img', { name: channel.qrAlt });
  await expect.poll(() => qr.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  await page.waitForTimeout(600);
  await shoot(page, testInfo, 'reportes-qr-modal', false);
});

test('captura de la primera pantalla de reportes (sin scroll)', async ({ page }, testInfo) => {
  const { channel, simularCanalReportes } = await import('./fixtures');
  await simularCanalReportes(page);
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
