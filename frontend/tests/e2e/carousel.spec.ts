import { expect, test, type Locator, type Page } from '@playwright/test';
import { channel, concepts, first, isDesktop } from './fixtures';

const region = (page: Page) => page.getByRole('region', { name: channel.examplesTitle });
const track = (page: Page) => region(page).getByRole('list');
const status = (page: Page) => region(page).locator('[data-carousel-status]');

async function metrics(list: Locator) {
  return list.evaluate((el) => ({
    scrollLeft: el.scrollLeft,
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
  }));
}

test.describe('Ejemplos de riesgo en carrusel', () => {
  test.use({ reducedMotion: 'reduce' });

  test.beforeEach(async ({ page }) => {
    await page.goto(channel.pageHref);
  });

  test('se desplaza en horizontal, sin scroll vertical interno ni desborde de la página', async ({ page }, testInfo) => {
    await expect(track(page).getByRole('listitem')).toHaveCount(channel.examples.length);
    const m = await metrics(track(page));
    expect(m.scrollWidth).toBeGreaterThan(m.clientWidth);
    expect(m.scrollHeight).toBeLessThanOrEqual(m.clientHeight);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // La siguiente tarjeta asoma: empieza dentro del riel y termina fuera.
    // Al centro de la pantalla: lejos de la barra fija inferior de "Reportar ahora".
    await track(page).evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const scrollY = await page.evaluate(() => window.scrollY);
    const [trackBox, secondBox] = await Promise.all([
      track(page).boundingBox(),
      track(page).getByRole('listitem').nth(1).boundingBox(),
    ]);
    if (!trackBox || !secondBox) throw new Error('Sin cajas');
    expect(secondBox.x).toBeLessThan(trackBox.x + trackBox.width);

    await expect(status(page)).toHaveText(`1 / ${channel.examples.length}`);
    const x = trackBox.x + trackBox.width / 2;
    const y = trackBox.y + trackBox.height / 2;
    if (isDesktop(testInfo)) {
      await page.mouse.move(x, y);
      await page.mouse.wheel(400, 0);
    } else {
      // Gesto real del pulgar: deslizar 250px hacia la izquierda.
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x + 100, y }] });
      for (let i = 1; i <= 10; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 100 - i * 25, y }] });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    await expect.poll(async () => (await metrics(track(page))).scrollLeft).toBeGreaterThan(0);
    await expect(status(page)).not.toHaveText(`1 / ${channel.examples.length}`);
    // El gesto horizontal no movió la página en vertical.
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
  });

  test('con el riel enfocado, ← → Inicio y Fin cambian de tarjeta y el indicador lo refleja', async ({ page }) => {
    const total = channel.examples.length;
    await track(page).focus();
    await page.keyboard.press('ArrowRight');
    await expect(status(page)).toHaveText(`2 / ${total}`);
    await page.keyboard.press('End');
    await expect(status(page)).toHaveText(`${total} / ${total}`);
    await page.keyboard.press('ArrowLeft');
    await expect.poll(async () => (await metrics(track(page))).scrollLeft).toBeLessThan(
      (await metrics(track(page))).scrollWidth - (await metrics(track(page))).clientWidth,
    );
    await page.keyboard.press('Home');
    await expect(status(page)).toHaveText(`1 / ${total}`);
    expect((await metrics(track(page))).scrollLeft).toBe(0);
  });

  test('escritorio: flechas anterior/siguiente, deshabilitadas en los extremos', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'Flechas solo desde lg');
    const prev = region(page).getByRole('button', { name: 'Ver anterior' });
    const next = region(page).getByRole('button', { name: 'Ver siguiente' });
    await expect(prev).toBeDisabled();
    await expect(next).toBeEnabled();
    await next.click();
    await expect(status(page)).toHaveText(`2 / ${channel.examples.length}`);
    await expect(prev).toBeEnabled();
    while (await next.isEnabled()) await next.click();
    await expect(status(page)).toHaveText(`${channel.examples.length} / ${channel.examples.length}`);
    await prev.click();
    await expect(next).toBeEnabled();
  });

  test('móvil: sin flechas y cada tarjeta ocupa ~78% del riel', async ({ page }, testInfo) => {
    test.skip(isDesktop(testInfo), 'Solo móvil');
    await expect(region(page).getByRole('button', { name: 'Ver siguiente' })).toBeHidden();
    const [trackBox, firstBox] = await Promise.all([
      track(page).boundingBox(),
      track(page).getByRole('listitem').first().boundingBox(),
    ]);
    if (!trackBox || !firstBox) throw new Error('Sin cajas');
    // El riel sangra hasta el borde de la pantalla; la tarjeta mide 78% del área de contenido (sin el padding).
    expect(trackBox.width).toBeCloseTo(360, 0);
    expect(firstBox.width / (trackBox.width - 40)).toBeCloseTo(0.78, 1);
  });

  test('los ejemplos de condiciones y actos inseguros también van en carrusel', async ({ page }) => {
    const conceptsRegion = page.getByRole('region', { name: concepts.title });
    for (const concept of concepts.items.filter((c) => c.examples)) {
      const card = conceptsRegion
        .getByRole('listitem')
        .filter({ has: page.getByRole('heading', { level: 3, name: concept.term }) });
      await card.locator('summary').click();
      const carousel = card.getByRole('region', { name: `${concepts.examplesLabel}: ${concept.term}` });
      await expect(carousel.getByRole('listitem')).toHaveCount(concept.examples?.length ?? 0);
      const m = await metrics(carousel.getByRole('list'));
      expect(m.scrollWidth).toBeGreaterThan(m.clientWidth);
      expect(m.scrollHeight).toBeLessThanOrEqual(m.clientHeight);
    }
    expect(first(concepts.items.filter((c) => c.examples), 'conceptos con ejemplos')).toBeDefined();
  });
});
