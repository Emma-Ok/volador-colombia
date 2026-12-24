import { expect, test, type Page } from '@playwright/test';
import { COOKIE_ADMIN } from '@volador/shared/reglas';
import { adminContent } from '@modules/admin/data/admin.data';
import { blockingViolations, esperarHidratacion, skipSinApi } from './fixtures';

/**
 * Accesibilidad del panel (axe, WCAG 2.2 AA). El ingreso se revisa siempre; las páginas internas piden una sesión real
 * de dev: entra al panel en el navegador, copia el valor de la cookie `sst_admin` y corre
 *
 *   PLAYWRIGHT_BASE_URL=http://localhost:4321 E2E_ADMIN_COOKIE=<valor> pnpm test:e2e:docker admin-a11y
 *
 * Solo lee: no guarda ni envía nada. Solo contra dev: si falla, la traza guarda lo que muestra la página.
 */

const { routes } = adminContent;
const SESION = process.env['E2E_ADMIN_COOKIE'];

const PAGINAS = [
  routes.inicio,
  routes.nuevo,
  routes.contratistas,
  routes.peligros,
  routes.reportes,
  routes.notificaciones,
  routes.evaluaciones,
  routes.programas,
  routes.configEmpresa,
  routes.configNotificaciones,
  routes.configPlazos,
  routes.configReportes,
];

/** Fichas: se abre la primera persona o reporte de la lista. */
const FICHAS = [
  { lista: routes.inicio, base: routes.trabajadorBase },
  { lista: routes.contratistas, base: routes.contratistas },
  { lista: routes.reportes, base: routes.reportes },
];

// Las entradas animan la opacidad: sin movimiento, axe mide el contraste del estado final.
test.use({ reducedMotion: 'reduce' });

/** Todo lo que se ve ya hidrató y terminó de pedir datos: axe no mide un esqueleto. */
async function revisar(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(await blockingViolations(page)).toEqual([]);
}

test('ingreso al panel: sin violaciones, también con el error a la vista', async ({ page }) => {
  await skipSinApi(page);
  await page.goto(routes.ingresar);
  await revisar(page);
  const formulario = page.locator('form');
  await esperarHidratacion(page, formulario);
  await formulario.getByRole('button').first().click();
  expect(await blockingViolations(page)).toEqual([]);
});

test.describe('Páginas internas del panel', () => {
  test.beforeEach(async ({ page, context, baseURL }) => {
    test.skip(!SESION, 'Sin sesión de admin: define E2E_ADMIN_COOKIE');
    await skipSinApi(page);
    if (SESION && baseURL) await context.addCookies([{ name: COOKIE_ADMIN, value: SESION, url: baseURL, httpOnly: true }]);
  });

  for (const ruta of PAGINAS) {
    test(`sin violaciones en ${ruta}`, async ({ page }) => {
      await page.goto(ruta);
      await expect(page, 'La sesión de E2E_ADMIN_COOKIE no es válida').not.toHaveURL(new RegExp(routes.ingresar));
      await revisar(page);
    });
  }

  for (const { lista, base } of FICHAS) {
    test(`sin violaciones en las pestañas de una ficha de ${base}`, async ({ page }) => {
      await page.goto(lista);
      await expect(page, 'La sesión de E2E_ADMIN_COOKIE no es válida').not.toHaveURL(new RegExp(routes.ingresar));
      await page.waitForLoadState('networkidle');
      const hrefs = await page.locator(`main a[href^="${base}/"]`).evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
      const ficha = hrefs.find((h) => /\/[\da-f]{8}-[\da-f-]{27}/.test(h));
      test.skip(ficha === undefined, 'La lista está vacía en esta base');
      await page.goto(ficha ?? lista);
      await revisar(page);
      for (const tab of await page.getByRole('tab').all()) {
        await tab.click();
        await revisar(page);
      }
    });
  }
});
