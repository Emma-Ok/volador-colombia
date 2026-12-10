import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { API_CONTRATISTAS, API_SST } from '@volador/shared/reglas';
import { navItems } from '@app/modules.config';
import { avisoOtraAudiencia } from '@modules/sst/lib/capacitacion';
import { blockingViolations, CONTRATISTA, esperarHidratacion, isDesktop, llenarIngreso, skipSinApi, TRABAJADOR } from './fixtures';

/**
 * Sección de la otra audiencia: aviso en la misma página (403) en vez de una redirección silenciosa, en los dos
 * sentidos. Necesita la API y las personas del seed de dev (solo inicia y cierra sesión: no reinicia a nadie).
 */

const CASOS = [
  {
    quien: 'trabajador',
    datos: TRABAJADOR,
    inicio: '/sst',
    ajena: '/contratistas',
    seccion: 'contratista',
    api: API_CONTRATISTAS.programa,
  },
  { quien: 'contratista', datos: CONTRATISTA, inicio: '/contratistas', ajena: '/sst', seccion: 'trabajador', api: API_SST.programa },
] as const;

/** Toca el enlace del menú superior (en el celular, dentro del menú desplegable). */
async function tocarMenu(page: Page, href: string, escritorio: boolean): Promise<void> {
  const nombre = navItems.find((i) => i.href === href)?.label ?? '';
  if (!escritorio) await page.locator('[data-nav-abrir]').click();
  const menu = escritorio ? page.getByRole('banner') : page.locator('[data-nav-movil]');
  await menu.getByRole('link', { name: nombre, exact: true }).first().click();
}

async function foto(page: Page, testInfo: TestInfo): Promise<string> {
  const path = testInfo.outputPath('aviso.png');
  await page.screenshot({ path });
  return path;
}

test.describe('Sección de la otra audiencia', () => {
  test.beforeEach(({ page }) => skipSinApi(page));

  for (const { quien, datos, inicio, ajena, seccion, api } of CASOS) {
    test(`${quien} en ${ajena}: aviso, volver y cambiar de cuenta`, async ({ page }, testInfo) => {
      // Recorre ingreso, aviso, regreso y salida: con `pnpm dev` en frío no cabe en los 30 s por defecto.
      test.setTimeout(120_000);
      const aviso = avisoOtraAudiencia(seccion, ajena);
      const enSuRecorrido = new RegExp(`${inicio}/(actividad/|certificado)`);
      await page.goto(inicio);
      await expect(page).toHaveURL(/\/sst\/ingresar/);
      await llenarIngreso(page, datos);
      await expect(page).toHaveURL(enSuRecorrido, { timeout: 30_000 });

      await tocarMenu(page, ajena, isDesktop(testInfo));
      const titulo = page.getByRole('heading', { level: 1, name: aviso.title });
      await expect(titulo).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText(aviso.message, { exact: true })).toBeVisible();
      expect(new URL(page.url()).pathname.replace(/\/$/, '')).toBe(ajena);
      expect((await page.request.get(api)).status()).toBe(403);
      for (const ruta of [ajena, `${ajena}/certificado`, `${ajena}/actividad/x`]) {
        expect((await page.request.get(ruta, { maxRedirects: 0 })).status(), ruta).toBe(403);
      }

      const volver = page.getByRole('link', { name: aviso.volver });
      const salir = page.getByRole('button', { name: aviso.cambiarCuenta });
      await esperarHidratacion(page, salir);
      expect(await blockingViolations(page)).toEqual([]);
      for (const ancho of isDesktop(testInfo) ? [1280] : [320, 360]) {
        await page.setViewportSize({ width: ancho, height: 740 });
        const desborde = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(desborde, `desborde a ${ancho}px`).toBeLessThanOrEqual(0);
        for (const boton of [volver, salir]) {
          const recortado = await boton.locator('span').evaluate((el) => el.scrollWidth > el.clientWidth);
          expect(recortado, `texto recortado a ${ancho}px`).toBe(false);
        }
      }
      await testInfo.attach('aviso', { path: await foto(page, testInfo), contentType: 'image/png' });

      await volver.click();
      await expect(page).toHaveURL(enSuRecorrido, { timeout: 30_000 });

      // Sin señal no sale a medias: lo dice y la sesión sigue.
      await page.goto(ajena);
      await esperarHidratacion(page, salir);
      await page.route(`**${API_SST.logout}`, (route) => route.abort());
      await salir.click();
      await expect(page.locator('[data-aviso-audiencia]').getByRole('alert')).toBeVisible();
      await page.unroute(`**${API_SST.logout}`);

      await salir.click();
      await page.waitForURL((url) => url.pathname.startsWith('/sst/ingresar') && url.searchParams.get('next') === ajena);
      expect((await page.request.get(API_SST.me)).status()).toBe(401);
    });
  }

  test('el "Salir" del header cierra la sesión y lleva al inicio', async ({ page }) => {
    await page.goto('/sst');
    await llenarIngreso(page, TRABAJADOR);
    await expect(page).toHaveURL(/\/sst\/(actividad\/|certificado)/, { timeout: 30_000 });
    await page.locator('[data-account-menu]').getByRole('button').click();
    await page.waitForURL((url) => url.pathname === '/');
    expect((await page.request.get(API_SST.me)).status()).toBe(401);
  });
});
