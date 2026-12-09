import { expect, test } from '@playwright/test';
import { site } from '@core/config/site';
import { modules } from '@app/modules.config';

const region = (page: import('@playwright/test').Page) => page.getByRole('region', { name: site.home.modulesTitle });

test.describe('Hub de módulos', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('muestra una tarjeta por módulo registrado', async ({ page }) => {
    // Sin un número fijo: la portada pinta lo que registra `modules.config` (SST, Contratistas y los próximos).
    expect(modules.map((m) => m.id)).toEqual(expect.arrayContaining(['sst', 'contratistas']));
    await expect(region(page).getByRole('listitem')).toHaveCount(modules.length);
  });

  test('los módulos activos enlazan a su ruta', async ({ page }) => {
    const active = modules.filter((m) => m.status === 'active');
    expect(active.map((m) => m.href)).toContain('/sst');
    for (const m of active) {
      const card = region(page).getByRole('listitem').filter({ hasText: m.title });
      await expect(card.getByRole('link')).toHaveAttribute('href', m.href);
    }
  });

  test('los módulos "Próximamente" están deshabilitados y no son enlaces', async ({ page }) => {
    const soon = modules.filter((m) => m.status === 'coming-soon');
    expect(soon).toHaveLength(3);
    for (const m of soon) {
      const card = region(page).getByRole('listitem').filter({ hasText: m.title });
      await expect(card.locator('[aria-disabled="true"]')).toBeVisible();
      await expect(card.getByText(site.home.comingSoonLabel, { exact: true })).toBeVisible();
      await expect(card.getByRole('link')).toHaveCount(0);
      await expect(card.locator('a')).toHaveCount(0);
    }
  });
});
