import { expect, test } from '@playwright/test';
import { API_ADMIN, API_SST } from '@volador/shared/reglas';
import { sstAccountMenu } from '@modules/sst/data/navigation.data';
import { adminContent } from '@modules/admin/data/admin.data';
import { ingresar, isDesktop, library, skipSinApi, TRABAJADOR } from './fixtures';

/**
 * Acceso al panel desde el portal. El botón "Panel SST" depende de `/api/sst/cuenta` (aquí simulada: corre también
 * con `astro preview`); el 403 real de la ruta y de la API necesita la API (`pnpm dev` + PLAYWRIGHT_BASE_URL).
 */

const { labels, adminHref } = sstAccountMenu;
const cuenta = (admin: boolean) => ({ trabajador: { nombre: 'Andrés' }, admin: admin ? { nombre: 'Carolina' } : null });

test.describe('Botón "Panel SST" según el rol', () => {
  for (const admin of [false, true]) {
    test(`${admin ? 'admin: se ve' : 'trabajador: no se renderiza'} en el header y en el menú del celular`, async ({ page }, testInfo) => {
      await page.route(`**${API_SST.cuenta}`, (route) => route.fulfill({ json: cuenta(admin) }));
      await page.goto(library.pageHref);
      await expect(page.locator('[data-account-greeting]')).toBeAttached();

      const enHeader = page.locator('[data-account-menu]').getByRole('link', { name: labels.adminAria });
      const enDrawer = page.locator('[data-nav-movil]').getByRole('link', { name: labels.adminAria });
      if (!admin) {
        await expect(page.locator('[data-account-admin]')).toHaveCount(0);
        return;
      }
      await expect(enHeader).toBeVisible();
      await expect(enHeader).toHaveAttribute('href', adminHref);
      if (isDesktop(testInfo)) return;
      await page.locator('[data-nav-abrir]').click();
      await expect(enDrawer).toBeVisible();
      await enDrawer.focus();
      await expect(enDrawer).toBeFocused();
    });
  }
});

test.describe('Un trabajador no entra al panel (403)', () => {
  test('la ruta /admin y la API del panel responden 403', async ({ page }) => {
    await skipSinApi(page);
    await ingresar(page, '/sst', TRABAJADOR);
    await expect(page.locator('[data-account-admin]')).toHaveCount(0);

    const api = await page.request.get(API_ADMIN.resumen);
    expect(api.status()).toBe(403);
    expect(await api.json()).toMatchObject({ codigo: 'solo_admin' });

    const res = await page.goto(adminContent.routes.inicio);
    expect(res?.status()).toBe(403);
    await expect(page.getByRole('heading', { name: adminContent.sinPermiso.title })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${adminContent.routes.inicio}$`));
  });
});
