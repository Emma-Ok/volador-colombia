import { expect, test, type Page } from '@playwright/test';
import type { ReporteCreado } from '@volador/shared';
import { API_REPORTES, REGLAS_DOCUMENTOS } from '@volador/shared/reglas';
import { RUTAS_REPORTE } from '@volador/shared/reportes-reglas';
import { reporteNuevoContent as textos } from '@modules/sst/data/reporteNuevo.data';
import { blockingViolations, esperarHidratacion, llenarIngreso, skipSinApi, TRABAJADOR } from './fixtures';

/**
 * Formulario de reportes con la sesión y los datos reales (necesita la API y el canal interno), pero con el envío y
 * la foto simulados: no deja reportes ni notificaciones en la base.
 */

const CREADO: ReporteCreado = {
  id: '00000000-0000-4000-8000-000000000001',
  consecutivo: 'RCI-0099',
  estado: 'abierto',
  creadoEn: '2026-12-10T15:00:00.000Z',
  tieneFoto: false,
};
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const { form } = textos;

/** Llega por el QR, ingresa y espera el formulario. */
async function abrirPorQr(page: Page): Promise<void> {
  await page.goto(`${RUTAS_REPORTE.nuevo}?empresa=${TRABAJADOR.empresa}`);
  await expect(page).toHaveURL(new RegExp(`/sst/ingresar\\?empresa=${TRABAJADOR.empresa}&next=`));
  await llenarIngreso(page, TRABAJADOR);
  await expect(page).toHaveURL(new RegExp(`${RUTAS_REPORTE.nuevo}$`), { timeout: 30_000 });
  await esperarHidratacion(page, page.locator('[data-reporte-form]'));
}

async function llenar(page: Page): Promise<void> {
  await page.getByRole('radio', { name: form.tipo.opciones.condicion.titulo }).check();
  await page.getByLabel(form.categoria.label).selectOption({ index: 1 });
  await page.getByLabel(form.lugar.label).fill('Torre 3, cuarto eléctrico');
  await page.getByLabel(form.descripcion.label).fill('Cable expuesto junto a la escalera');
}

/** Solo la página: la barra de herramientas de `astro dev` repite los textos de la isla. */
const contenido = (page: Page) => page.locator('#contenido');
const enviar = (page: Page) => page.getByRole('button', { name: form.enviar }).click();

test.describe('Formulario de reportes', () => {
  test.beforeEach(async ({ page }) => {
    await skipSinApi(page);
    await abrirPorQr(page);
  });

  test('marca lo que falta y lleva el foco al primer error', async ({ page }) => {
    await enviar(page);
    await expect(contenido(page).getByText(form.errores.tipo)).toBeVisible();
    await expect(contenido(page).getByText(form.errores.lugar)).toBeVisible();
    await expect(page.getByRole('radio', { name: form.tipo.opciones.acto.titulo })).toBeFocused();
    expect(await blockingViolations(page)).toEqual([]);
  });

  test('crea el reporte, sube la foto y muestra el consecutivo', async ({ page }) => {
    await page.route(`**${API_REPORTES.crear}`, (route) => route.fulfill({ status: 201, json: CREADO }));
    await page.route(`**${API_REPORTES.foto(CREADO.id)}`, (route) => route.fulfill({ json: { ...CREADO, tieneFoto: true } }));
    await llenar(page);
    await page.locator('[data-foto-galeria]').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: PNG });
    await expect(page.getByAltText(form.foto.alt)).toBeVisible();
    await enviar(page);
    await expect(page.getByRole('heading', { name: 'Reporte RCI-0099 registrado' })).toBeFocused();
    await expect(contenido(page).getByText(textos.enviado.conFoto)).toBeVisible();
    expect(await blockingViolations(page)).toEqual([]);
  });

  test('sin señal conserva lo escrito y, al reintentar, usa la misma clave de idempotencia', async ({ page }) => {
    const claves: (string | undefined)[] = [];
    await page.route(`**${API_REPORTES.crear}`, async (route) => {
      claves.push(route.request().headers()[REGLAS_DOCUMENTOS.cabeceraIdempotencia.toLowerCase()]);
      if (claves.length === 1) return route.abort('internetdisconnected');
      return route.fulfill({ status: 201, json: CREADO });
    });
    await llenar(page);
    await enviar(page);
    await expect(contenido(page).getByText(form.red)).toBeVisible();
    await expect(page.getByLabel(form.lugar.label)).toHaveValue('Torre 3, cuarto eléctrico');
    // También sobrevive a una recarga.
    await page.reload();
    await esperarHidratacion(page, page.locator('[data-reporte-form]'));
    await expect(page.getByLabel(form.lugar.label)).toHaveValue('Torre 3, cuarto eléctrico');
    await enviar(page);
    await expect(page.getByRole('heading', { name: 'Reporte RCI-0099 registrado' })).toBeVisible();
    expect(claves[0]).toBeTruthy();
    expect(claves[1]).toBe(claves[0]);
  });
});
