import { expect, test, type ConsoleMessage, type Locator, type Page } from '@playwright/test';
import {
  channel,
  first,
  gotoInduction,
  isDesktop,
  library,
  openTask,
  program,
  stubExternalServices,
  trainingResources,
} from './fixtures';

/**
 * Hojas y diálogos (`DetailSheet`): al abrir, el foco entra en la hoja. Si se queda en el disparador, Radix oculta
 * el resto de la página con `aria-hidden` mientras ese elemento tiene el foco, y Chrome avisa en consola:
 * "Blocked aria-hidden on an element because its descendant retained focus".
 */

const ARIA_HIDDEN_WARNING = /aria-hidden/i;

function collectAriaHiddenWarnings(page: Page): string[] {
  const warnings: string[] = [];
  page.on('console', (msg: ConsoleMessage) => {
    if (ARIA_HIDDEN_WARNING.test(msg.text())) warnings.push(msg.text());
  });
  return warnings;
}

async function expectFocusInside(sheet: Locator): Promise<void> {
  await expect(sheet).toBeVisible();
  await expect.poll(() => sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
}

const trainingResource = first(
  trainingResources.filter((r) => r.kind === 'presentation' || r.kind === 'video'),
  'presentaciones o videos de la biblioteca',
);

test.describe('Hojas de detalle: el foco entra en la hoja (sin avisos de aria-hidden)', () => {
  test('inducción: la hoja de una actividad', async ({ page }, testInfo) => {
    test.skip(isDesktop(testInfo), 'En escritorio el detalle va en línea, sin hoja');
    const warnings = collectAriaHiddenWarnings(page);
    await gotoInduction(page);
    const activity = first(program.steps.flatMap((s) => s.activities), 'actividades');
    const sheet = await openTask(page, activity, testInfo);
    await expectFocusInside(sheet);
    expect(warnings).toEqual([]);
  });

  test('capacitaciones: el visor de un recurso', async ({ page }) => {
    const warnings = collectAriaHiddenWarnings(page);
    await stubExternalServices(page);
    await page.goto(library.pageHref);
    const card = page
      .getByRole('listitem')
      .filter({ has: page.getByRole('heading', { name: trainingResource.title, exact: true }) });
    const label = trainingResource.kind === 'video' ? library.labels.watch : library.labels.open;
    await card.getByRole('button', { name: label, exact: true }).click();
    await expectFocusInside(page.getByRole('dialog', { name: trainingResource.title }));
    expect(warnings).toEqual([]);
  });

  test('reportes: el modal del QR', async ({ page }) => {
    const warnings = collectAriaHiddenWarnings(page);
    await page.goto(channel.pageHref);
    await page.locator('[data-report-card]').getByRole('button', { name: channel.showQrLabel }).click();
    await expectFocusInside(page.getByRole('dialog', { name: channel.qrModalTitle }));
    expect(warnings).toEqual([]);
  });
});
