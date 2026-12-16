import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { API_REPORTES } from '@volador/shared/reglas';
import { channel, concepts, esperarHidratacion, isDesktop, ocultarBarraDev, simularCanalReportes } from './fixtures';

/** Canal simulado (`simularCanalReportes`): el formulario del portal, con el código de la empresa para el ingreso. */
const FORM_HREF = '/sst/reportes/nuevo?empresa=VOLADOR';
const URL_EXTERNA = 'https://docs.google.com/forms/d/e/ejemplo/viewform';

const card = (page: Page): Locator => page.locator('[data-report-card]');
const cardQr = (page: Page): Locator => card(page).getByRole('img', { name: channel.qrAlt });
const showQr = (page: Page): Locator => card(page).getByRole('button', { name: channel.showQrLabel });
const qrModal = (page: Page): Locator => page.getByRole('dialog', { name: channel.qrModalTitle });

/** Abre el modal del QR y devuelve su imagen (ya cargada). */
async function openQrModal(page: Page): Promise<Locator> {
  await showQr(page).click();
  const modal = qrModal(page);
  await expect(modal).toBeVisible();
  const img = modal.getByRole('img', { name: channel.qrAlt });
  await expectLoaded(img);
  return img;
}
const stickyBar = (page: Page): Locator => page.locator('[data-report-sticky-bar]');

/** Lleva el registro de las peticiones del QR. */
function trackQrRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes(API_REPORTES.qr)) urls.push(request.url());
  });
  return urls;
}

/** Recarga y espera a que la tarjeta responda (contra `astro dev` tarda más en hidratar). */
async function recargar(page: Page): Promise<void> {
  await page.reload();
  await esperarHidratacion(page, card(page));
}

async function expectLoaded(img: Locator): Promise<void> {
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
}

async function blockingViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => ({ id: v.id, impact: v.impact, targets: v.nodes.map((n) => n.target.join(' ')) }));
}

test.describe('Canal de reportes: tarjeta de reporte', () => {
  test.beforeEach(async ({ page }) => {
    await ocultarBarraDev(page);
    await simularCanalReportes(page);
    await page.goto(channel.pageHref);
    await esperarHidratacion(page, card(page));
  });

  test('canal interno: "Reportar ahora" lleva al formulario del portal, en la misma pestaña', async ({ page }) => {
    const link = card(page).getByRole('link', { name: channel.ctaLabel });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', FORM_HREF);
    await expect(link).not.toHaveAttribute('target');
    // Una sola acción "Reportar ahora" en la página (la barra móvil solo aparece tras hacer scroll).
    await expect(page.getByRole('link', { name: channel.ctaLabel })).toHaveCount(1);
    await expect(page.getByRole('button', { name: channel.ctaLabel })).toHaveCount(0);
  });

  test('canal externo: "Reportar ahora" abre la dirección configurada en pestaña nueva', async ({ page }) => {
    await simularCanalReportes(page, { canal: 'externo', url: URL_EXTERNA, codigoEmpresa: 'VOLADOR' });
    await recargar(page);
    const link = card(page).getByRole('link', { name: channel.ctaLabel });
    await expect(link).toHaveAttribute('href', URL_EXTERNA);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  test('sin respuesta de la API, "Reportar ahora" lleva al formulario del portal y el QR avisa', async ({ page }) => {
    await page.route('**/api/publico/reportes/**', (route) => route.abort());
    await recargar(page);
    await expect(card(page).getByRole('link', { name: channel.ctaLabel })).toHaveAttribute('href', '/sst/reportes/nuevo');
    await showQr(page).click();
    await expect(qrModal(page).getByText(channel.qrError)).toBeVisible();
  });

  test('"Descargar QR" baja un PNG con nombre propio (tarjeta y modal)', async ({ page }, testInfo) => {
    const expectDownload = async (scope: Locator) => {
      const descarga = page.waitForEvent('download');
      await scope.getByRole('button', { name: channel.downloadQrLabel }).click();
      expect((await descarga).suggestedFilename()).toBe('qr-reportes-volador.png');
    };
    // Con el modal abierto el resto de la página queda inerte: primero la tarjeta (escritorio).
    if (isDesktop(testInfo)) await expectDownload(card(page));
    await openQrModal(page);
    await expectDownload(qrModal(page));
  });

  test('el QR que se muestra es el de la API (siempre el vigente)', async ({ page }, testInfo) => {
    const expectQr = async (img: Locator) => {
      await expectLoaded(img);
      await expect(img).toHaveAttribute('src', API_REPORTES.qr);
    };
    if (isDesktop(testInfo)) await expectQr(cardQr(page));
    await expectQr(await openQrModal(page));
  });

  test('escritorio 1280x800: QR y "Reportar ahora" en la misma tarjeta, completa y sin scroll', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'Layout de escritorio');
    const box = await card(page).boundingBox();
    const viewport = page.viewportSize();
    expect(box).not.toBeNull();
    if (box && viewport) {
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
      // A la derecha, alineada arriba con el título de la página.
      const title = await page.getByRole('heading', { level: 1 }).boundingBox();
      expect(Math.abs((title?.y ?? 0) - box.y)).toBeLessThanOrEqual(8);
      expect(box.x).toBeGreaterThan(viewport.width / 2);
    }
    await expect(card(page).getByRole('link', { name: channel.ctaLabel })).toBeInViewport({ ratio: 1 });
    await expect(cardQr(page)).toBeInViewport({ ratio: 1 });
    await expectLoaded(cardQr(page));
    // Además del QR visible, el botón para verlo ampliado.
    await expect(showQr(page)).toBeInViewport({ ratio: 1 });
    // Fija al hacer scroll.
    await page.mouse.wheel(0, 1200);
    await expect(card(page).getByRole('link', { name: channel.ctaLabel })).toBeInViewport({ ratio: 1 });
    await expect(stickyBar(page)).toHaveCount(0);
  });

  test('móvil 360x740: "Reportar ahora" sin scroll; el QR se descarga solo al abrir el modal', async ({ page }, testInfo) => {
    test.skip(isDesktop(testInfo), 'Primera pantalla del móvil');
    const requests = trackQrRequests(page);
    await recargar(page);
    await page.waitForLoadState('networkidle');
    await expect(card(page).getByRole('link', { name: channel.ctaLabel })).toBeInViewport({ ratio: 1 });
    await expect(showQr(page)).toBeVisible();
    await expect(cardQr(page)).toBeHidden();
    expect(requests).toEqual([]);
    await openQrModal(page);
    expect(requests.length).toBeGreaterThan(0);
  });

  test('el QR ya no se pliega: no hay disparadores con aria-expanded en la tarjeta', async ({ page }) => {
    await expect(card(page).locator('[aria-expanded], [aria-controls], [data-state]')).toHaveCount(0);
    await expect(showQr(page)).toHaveAttribute('aria-haspopup', 'dialog');
  });

  test('el botón abre el QR ampliado en un modal; se cierra con la X y con Esc, y el foco vuelve al botón', async ({ page }, testInfo) => {
    const img = await openQrModal(page);
    const modal = qrModal(page);
    await expect(modal).toHaveAccessibleDescription(`${channel.credentialTitle} · Volador Colombia`);
    await expect(modal.getByText(channel.qrBrightnessHint, { exact: true })).toBeVisible();
    // Un solo botón de cierre: la X de la cabecera ("Cerrar" es su nombre accesible). "Descargar QR" se mantiene.
    await expect(modal.getByRole('button', { name: channel.close, exact: true })).toHaveCount(1);
    await expect(modal.getByText(channel.close, { exact: true })).toHaveCount(0);
    await expect(modal.getByRole('button', { name: channel.downloadQrLabel })).toBeVisible();
    await expect(img).toBeInViewport({ ratio: 1 });
    const box = await img.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(280);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(280);
    // Móvil: hoja casi a pantalla completa; escritorio: diálogo centrado.
    if (!isDesktop(testInfo)) {
      const sheet = await modal.boundingBox();
      expect(sheet?.height ?? 0).toBeGreaterThan((page.viewportSize()?.height ?? 0) * 0.9);
    }
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
    await expect(showQr(page)).toBeFocused();
    // También cierra con la X.
    await showQr(page).click();
    await qrModal(page).getByRole('button', { name: channel.close, exact: true }).click();
    await expect(qrModal(page)).toBeHidden();
    await expect(showQr(page)).toBeFocused();
  });

  test('móvil: el modal del QR se cierra arrastrando la hoja hacia abajo', async ({ page }, testInfo) => {
    test.skip(isDesktop(testInfo), 'Gesto de la hoja inferior (vaul)');
    await openQrModal(page);
    const modal = qrModal(page);
    // vaul ignora arrastres en los primeros ~500ms tras abrir (evita cierres accidentales).
    await page.waitForTimeout(600);
    const box = await modal.locator('[data-drawer-handle]').boundingBox();
    if (!box) throw new Error('Manija sin caja');
    await page.mouse.move(box.x + box.width / 2, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + 400, { steps: 10 });
    await page.mouse.up();
    await expect(modal).toBeHidden();
    await expect(showQr(page)).toBeFocused();
  });

  test('mantiene la pantalla encendida con el modal abierto y la libera al cerrar (Wake Lock)', async ({ page }) => {
    await page.addInitScript(() => {
      const log: string[] = [];
      Object.defineProperty(window, '__wakeLog', { value: log });
      Object.defineProperty(navigator, 'wakeLock', {
        configurable: true,
        value: {
          request: async () => {
            log.push('request');
            const sentinel = {
              released: false,
              release: async () => {
                sentinel.released = true;
                log.push('release');
              },
            };
            return sentinel;
          },
        },
      });
    });
    await recargar(page);
    const log = () => page.evaluate(() => [...((window as unknown as { __wakeLog: string[] }).__wakeLog ?? [])]);
    expect(await log()).toEqual([]);
    await openQrModal(page);
    await expect.poll(log).toEqual(['request']);
    await page.keyboard.press('Escape');
    await expect.poll(log).toEqual(['request', 'release']);
  });

  test('sin Wake Lock en el navegador, el modal abre sin errores', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => {
      // Navegadores sin la API: `'wakeLock' in navigator` es falso.
      delete (Navigator.prototype as unknown as Record<string, unknown>)['wakeLock'];
    });
    await recargar(page);
    expect(await page.evaluate(() => 'wakeLock' in navigator)).toBe(false);
    await openQrModal(page);
    await page.keyboard.press('Escape');
    await expect(qrModal(page)).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('móvil: la barra fija aparece al hacer scroll y apunta al formulario', async ({ page }, testInfo) => {
    test.skip(isDesktop(testInfo), 'Barra fija del móvil');
    await expect(stickyBar(page)).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const bar = stickyBar(page);
    await expect(bar).toBeVisible();
    const link = bar.getByRole('link', { name: channel.ctaLabel });
    await expect(link).toHaveAttribute('href', FORM_HREF);
    // Pegada al borde inferior una vez termina la entrada (slide de 8px, 200ms).
    const viewportHeight = page.viewportSize()?.height ?? 0;
    await expect
      .poll(async () => {
        const box = await bar.boundingBox();
        return box ? Math.abs(box.y + box.height - viewportHeight) : Number.POSITIVE_INFINITY;
      })
      .toBeLessThanOrEqual(1);
    // El pie de página no queda tapado: hay espacio reservado al final.
    await expect(page.getByRole('contentinfo')).toBeInViewport();
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(bar).toHaveCount(0);
  });

  test('"¿Cómo funciona el reporte?" lista los pasos en orden', async ({ page }) => {
    expect(channel.howItWorks).toHaveLength(3);
    const list = page.getByRole('list', { name: channel.howItWorksTitle });
    await expect(list).toBeVisible();
    const items = list.getByRole('listitem');
    await expect(items).toHaveCount(channel.howItWorks.length);
    for (const [i, step] of channel.howItWorks.entries()) {
      await expect(items.nth(i).getByText(step.title, { exact: true })).toBeVisible();
      await expect(items.nth(i)).toContainText(String(i + 1).padStart(2, '0'));
    }
  });

  test('permite volver a la inducción', async ({ page }) => {
    await expect(page.getByRole('link', { name: channel.backLabel })).toHaveAttribute('href', channel.backHref);
  });

  test('los conceptos clave se abren en un modal con su texto oficial y quedan marcados como leídos', async ({ page }) => {
    const region = page.getByRole('region', { name: concepts.title });
    await region.scrollIntoViewIfNeeded();
    await esperarHidratacion(page, region);
    expect(concepts.items.map((c) => c.id)).toEqual(['peligro', 'riesgo', 'condiciones-inseguras', 'actos-inseguros']);
    await expect(region.getByRole('listitem')).toHaveCount(concepts.items.length);
    for (const concept of concepts.items) {
      const card = region.locator(`[data-concepto="${concept.id}"]`);
      await expect(card).toContainText(concepts.openLabel);
      await card.click();
      const modal = page.getByRole('dialog', { name: concept.term });
      await expect(modal.getByText(concept.definition, { exact: true })).toBeVisible();
      if (concept.detail) await expect(modal.getByText(concept.detail, { exact: true })).toBeVisible();
      for (const example of concept.examples ?? []) await expect(modal.getByText(example, { exact: true })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(modal).toBeHidden();
      await expect(card).toBeFocused();
      await expect(card).toContainText(concepts.readLabel);
    }
  });

  test('sin violaciones serious/critical con la barra fija (axe)', async ({ page }, testInfo) => {
    if (!isDesktop(testInfo)) {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect(stickyBar(page)).toBeVisible();
    }
    expect(await blockingViolations(page)).toEqual([]);
  });

  test('sin violaciones serious/critical con el modal del QR abierto (axe)', async ({ page }) => {
    await openQrModal(page);
    // Fin de la animación de entrada: axe mide el estado final.
    await page.waitForTimeout(600);
    expect(await blockingViolations(page)).toEqual([]);
  });
});

test.describe('Canal de reportes con movimiento reducido', () => {
  test.use({ reducedMotion: 'reduce' });

  test('móvil: la barra fija aparece sin animación ni errores', async ({ page }, testInfo) => {
    test.skip(isDesktop(testInfo), 'Barra fija del móvil');
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await simularCanalReportes(page);
    await page.goto(channel.pageHref);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const bar = stickyBar(page);
    await expect(bar).toBeVisible();
    // Sin desplazamiento: ya está en su lugar final.
    expect(await bar.evaluate((el) => getComputedStyle(el).transform)).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
    expect(errors).toEqual([]);
  });
});
