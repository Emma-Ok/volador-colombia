import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { esperarHidratacion, first, library, stubExternalServices, trainingResources } from './fixtures';

const { labels } = library;
const canva = first(
  trainingResources.filter((r) => r.provider === 'canva' && r.kind === 'presentation'),
  'presentaciones de Canva',
);
/** Puede no haber ninguna (todas publicadas): las pruebas del estado vacío se omiten. */
const emptyCategory = library.categories.find((c) => c.resources.length === 0);
const filled = library.categories.filter((c) => c.resources.length > 0);

const filters = (page: Page) => page.getByRole('group', { name: labels.filterGroup });
const chip = (page: Page, title: string) => filters(page).getByRole('button', { name: new RegExp(`^${title}`) });
const categoryRegion = (page: Page, title: string) => page.getByRole('region', { name: title, exact: true });
const resourceCard = (page: Page, title: string) =>
  page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title, exact: true }) });

async function blockingViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => ({ id: v.id, impact: v.impact, targets: v.nodes.map((n) => n.target.join(' ')) }));
}

test.describe('Biblioteca de capacitaciones', () => {
  test.use({ reducedMotion: 'reduce' });

  test.beforeEach(async ({ page }) => {
    await stubExternalServices(page);
    await page.goto(library.pageHref);
    await expect(filters(page)).toBeVisible();
    await esperarHidratacion(page, filters(page));
  });

  test('la pestaña Capacitaciones del módulo queda activa', async ({ page }) => {
    await expect(page.locator(`a[href="${library.pageHref}"][aria-current="page"]`)).toHaveCount(1);
  });

  test('"Todas" muestra todas las categorías y sus recursos', async ({ page }) => {
    await expect(chip(page, labels.filterAll)).toHaveAttribute('aria-pressed', 'true');
    for (const category of library.categories) {
      await expect(categoryRegion(page, category.title)).toBeVisible();
    }
    for (const resource of trainingResources) {
      await expect(resourceCard(page, resource.title)).toBeVisible();
    }
  });

  test('filtrar por categoría muestra solo esa categoría', async ({ page }) => {
    for (const category of filled) {
      await chip(page, category.title).click();
      await expect(chip(page, category.title)).toHaveAttribute('aria-pressed', 'true');
      await expect(chip(page, labels.filterAll)).toHaveAttribute('aria-pressed', 'false');
      await expect(categoryRegion(page, category.title)).toBeVisible();
      for (const other of library.categories.filter((c) => c.id !== category.id)) {
        await expect(categoryRegion(page, other.title)).toHaveCount(0);
      }
      await expect(
        categoryRegion(page, category.title)
          .getByRole('listitem')
          .filter({ has: page.getByRole('heading') }),
      ).toHaveCount(category.resources.length);
    }
  });

  test('una categoría sin recursos muestra el estado vacío', async ({ page }) => {
    test.skip(emptyCategory === undefined, 'Todas las categorías tienen recursos publicados');
    if (!emptyCategory) return;
    await chip(page, emptyCategory.title).click();
    const region = categoryRegion(page, emptyCategory.title);
    await expect(region.getByText(labels.empty, { exact: true })).toBeVisible();
    await expect(region.getByRole('listitem')).toHaveCount(0);
  });

  test('la presentación de Canva abre en modal con iframe y respaldo externo', async ({ page }) => {
    const card = resourceCard(page, canva.title);
    const trigger = card.getByRole('button', { name: labels.open, exact: true });
    await trigger.click();

    const dialog = page.getByRole('dialog', { name: canva.title });
    await expect(dialog).toBeVisible();
    const iframe = dialog.locator('iframe');
    await expect(iframe).toHaveAttribute('src', canva.embedUrl ?? '');
    await expect(iframe).toHaveAttribute('allow', /fullscreen/);
    const box = await iframe.boundingBox();
    expect(box).not.toBeNull();
    if (box) expect(box.width / box.height).toBeCloseTo(16 / 9, 1);

    const external = dialog.getByRole('link', { name: labels.openExternal });
    await expect(external).toHaveAttribute('href', canva.externalUrl);
    await expect(external).toHaveAttribute('target', '_blank');
    await expect(external).toHaveAttribute('rel', /noopener/);

    expect(await blockingViolations(page)).toEqual([]);

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('la guía PDF de la capacitación IPVRDC está en la biblioteca y se sirve como PDF', async ({ page, request }) => {
    const guide = first(
      trainingResources.filter((r) => r.kind === 'document'),
      'guías PDF',
    );
    expect(guide.externalUrl).toBe('/docs/sst/capacitacion-ipvrdc.pdf');
    await expect(resourceCard(page, guide.title)).toBeVisible();
    const res = await request.get(guide.externalUrl);
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('application/pdf');
  });

  test('cada recurso publicado ofrece abrirse en pestaña nueva', async ({ page }) => {
    for (const resource of trainingResources.filter((r) => !r.isPlaceholder)) {
      const link = resourceCard(page, resource.title).getByRole('link', { name: labels.openExternal });
      await expect(link).toHaveAttribute('href', resource.externalUrl);
      await expect(link).toHaveAttribute('target', '_blank');
    }
  });

  test('los recursos pendientes se muestran sin acciones', async ({ page }) => {
    for (const resource of trainingResources.filter((r) => r.isPlaceholder)) {
      const card = resourceCard(page, resource.title);
      await expect(card.getByRole('button', { name: labels.comingSoon })).toBeDisabled();
      await expect(card.getByRole('link')).toHaveCount(0);
    }
  });

  test('sin violaciones serious/critical (axe)', async ({ page }) => {
    expect(await blockingViolations(page)).toEqual([]);
    const lastCategory = library.categories.at(-1);
    if (!lastCategory) throw new Error('Faltan categorías');
    await chip(page, (emptyCategory ?? lastCategory).title).click();
    expect(await blockingViolations(page)).toEqual([]);
  });
});
