import { expect, test, type Page } from '@playwright/test';
import { first, gotoInduction, isDesktop, labels, openTask, steps, videos } from './fixtures';

const video = first(
  videos.filter((v) => !v.isPlaceholder),
  'videos publicados',
);
const videoStep = first(
  steps.filter((s) => s.activities.some((a) => a.id === video.id)),
  'el paso del video',
);

const stage = (page: Page) => page.locator('[data-video-stage]');
const trigger = (page: Page) => page.getByRole('button', { name: labels.video.fullscreen, exact: true });
const exitButton = (page: Page) => page.getByRole('button', { name: labels.video.exitFullscreen });
const rootOverflow = (page: Page) => page.evaluate(() => document.documentElement.style.overflow);

/** Safari de iPhone: no hay `requestFullscreen` para un `<div>`. */
async function withoutFullscreenApi(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(Element.prototype, 'requestFullscreen', { configurable: true, value: undefined });
    Object.defineProperty(Document.prototype, 'fullscreenEnabled', { configurable: true, get: () => false });
  });
}

/** Guarda una referencia al iframe para comprobar luego que es el mismo nodo (no se recargó el video). */
async function rememberIframe(page: Page): Promise<void> {
  await stage(page)
    .locator('iframe')
    .evaluate((el) => Reflect.set(window, '__videoIframe', el));
}

async function sameIframe(page: Page): Promise<boolean> {
  return page.evaluate(() => document.querySelector('[data-video-stage] iframe') === Reflect.get(window, '__videoIframe'));
}

test.describe('Video a pantalla completa sin salir del portal', () => {
  test('iPhone (sin Fullscreen API): capa negra a pantalla completa, scroll bloqueado, Esc y X la cierran', async ({ page }, testInfo) => {
    test.skip(isDesktop(testInfo), 'Viewport de iPhone: proyecto mobile');
    await page.setViewportSize({ width: 390, height: 844 });
    await withoutFullscreenApi(page);
    await gotoInduction(page, `#${videoStep.anchor}`);
    const sheet = await openTask(page, video, testInfo);
    await rememberIframe(page);

    await trigger(page).click();
    await expect(stage(page)).toHaveAttribute('data-mode', 'overlay');
    await expect(page.getByRole('dialog', { name: `${labels.video.fullscreen}: ${video.title}` })).toBeVisible();
    // Cubre todo el viewport (capa superior: no la limita la hoja que la contiene) y el video va a 16:9.
    const box = await stage(page).boundingBox();
    expect(box).toEqual({ x: 0, y: 0, width: 390, height: 844 });
    const frame = await stage(page).locator('iframe').boundingBox();
    expect(frame?.width).toBeCloseTo(390, 0);
    if (frame) expect(frame.width / frame.height).toBeCloseTo(16 / 9, 1);
    await expect(exitButton(page)).toBeVisible();
    await expect(exitButton(page)).toBeFocused();
    expect(await rootOverflow(page)).toBe('hidden');
    expect(await sameIframe(page)).toBe(true);

    // Esc cierra solo la capa: la hoja del video sigue abierta y el foco vuelve al botón.
    await page.keyboard.press('Escape');
    await expect(stage(page)).toHaveAttribute('data-mode', 'inline');
    await expect(sheet).toBeVisible();
    await expect(trigger(page)).toBeFocused();
    expect(await rootOverflow(page)).toBe('');
    expect(await sameIframe(page)).toBe(true);

    // La X también la cierra.
    await trigger(page).click();
    await expect(stage(page)).toHaveAttribute('data-mode', 'overlay');
    await exitButton(page).click();
    await expect(stage(page)).toHaveAttribute('data-mode', 'inline');
    await expect(trigger(page)).toBeFocused();
    await expect(sheet).toBeVisible();
  });

  test('con Fullscreen API: el escenario del video pasa a pantalla completa y la X sale', async ({ page }, testInfo) => {
    await gotoInduction(page, `#${videoStep.anchor}`);
    await openTask(page, video, testInfo);
    await rememberIframe(page);
    await trigger(page).click();
    await expect(stage(page)).toHaveAttribute('data-mode', /native|overlay/);
    if ((await stage(page).getAttribute('data-mode')) === 'native') {
      expect(await page.evaluate(() => document.fullscreenElement?.hasAttribute('data-video-stage'))).toBe(true);
    }
    await exitButton(page).click();
    await expect(stage(page)).toHaveAttribute('data-mode', 'inline');
    expect(await page.evaluate(() => document.fullscreenElement)).toBeNull();
    await expect(trigger(page)).toBeFocused();
    expect(await sameIframe(page)).toBe(true);
  });

  test.describe('con movimiento reducido', () => {
    test.use({ reducedMotion: 'reduce' });

    test('la capa aparece sin transición', async ({ page }, testInfo) => {
      await withoutFullscreenApi(page);
      await gotoInduction(page, `#${videoStep.anchor}`);
      await openTask(page, video, testInfo);
      await trigger(page).click();
      await expect(stage(page)).toHaveAttribute('data-mode', 'overlay');
      expect(await stage(page).evaluate((el) => el.getAnimations().length)).toBe(0);
    });
  });
});
