import { expect, test, type Locator } from '@playwright/test';
import { channel } from './fixtures';

/**
 * "Reportar ahora" con fuerza: nunca deshabilitado, opaco y con contraste AA (≥ 4.5:1) entre el texto y el fondo,
 * en modo claro y oscuro del sistema (el portal es solo claro: el modo oscuro del celular no debe lavarlo).
 */
async function contrastOf(button: Locator): Promise<{ ratio: number; opacity: number; bg: string; fg: string }> {
  return button.evaluate((el) => {
    // Convierte cualquier color CSS (oklch, color-mix…) a sRGB pintándolo en un canvas.
    const toRgba = (color: string): [number, number, number, number] => {
      const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Sin canvas 2D');
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0, a = 0] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const luminance = ([r, g, b]: readonly number[]) => {
      const lin = (c: number) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * lin(r ?? 0) + 0.7152 * lin(g ?? 0) + 0.0722 * lin(b ?? 0);
    };
    const style = getComputedStyle(el);
    const [br, bg, bb, ba] = toRgba(style.backgroundColor);
    // Fondo con alfa: se compone sobre el blanco de la tarjeta.
    const composed = [br, bg, bb].map((c) => c * ba + 255 * (1 - ba));
    const fg = toRgba(style.color);
    const [hi, lo] = [luminance(composed), luminance(fg)].sort((x, y) => y - x);
    let opacity = 1;
    for (let node: Element | null = el; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
    return { ratio: ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05), opacity, bg: style.backgroundColor, fg: style.color };
  });
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`"Reportar ahora" en modo ${colorScheme === 'light' ? 'claro' : 'oscuro'} del sistema`, () => {
    test.use({ colorScheme });

    test('no está deshabilitado, es opaco y su texto tiene contraste AA', async ({ page }) => {
      await page.goto(channel.pageHref);
      const button = page.locator('[data-report-card]').getByRole('link', { name: channel.ctaLabel });
      await expect(button).toBeVisible();
      await expect(button).not.toHaveAttribute('disabled');
      await expect(button).not.toHaveAttribute('aria-disabled', 'true');
      const { ratio, opacity, bg, fg } = await contrastOf(button);
      expect(opacity, 'opacidad acumulada').toBe(1);
      expect(ratio, `contraste ${fg} sobre ${bg}`).toBeGreaterThanOrEqual(4.5);
    });
  });
}
