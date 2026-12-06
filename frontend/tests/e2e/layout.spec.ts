import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { isAvailable } from '@modules/sst/services/progress';
import {
  ROUTES,
  gotoInduction,
  isDesktop,
  labels,
  storageKey,
  steps,
  stubExternalServices,
  trackableIds,
  waitForInductionReady,
} from './fixtures';

for (const route of ROUTES) {
  test(`sin scroll horizontal en ${route.path}`, async ({ page }) => {
    await stubExternalServices(page);
    await page.goto(route.path);
    if (route.path === '/sst') await waitForInductionReady(page);
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  });
}

async function observeCls(page: Page): Promise<void> {
  await page.addInitScript(() => {
    interface LayoutShiftEntry extends PerformanceEntry {
      readonly value: number;
      readonly hadRecentInput: boolean;
    }
    const w = window as unknown as { __cls: number };
    w.__cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as LayoutShiftEntry[]) {
        if (!entry.hadRecentInput) w.__cls += entry.value;
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
}

async function measureClsOnInduction(page: Page): Promise<number> {
  await page.goto('/sst', { waitUntil: 'load' });
  await waitForInductionReady(page);
  // Da tiempo a que se asienten fuentes, hidratación y la carga del progreso.
  await page.waitForTimeout(1000);
  return page.evaluate(() => (window as unknown as { __cls: number }).__cls);
}

test('CLS de /sst menor que 0.05 (primera visita)', async ({ page }) => {
  await stubExternalServices(page);
  await observeCls(page);
  expect(await measureClsOnInduction(page)).toBeLessThan(0.05);
});

test('CLS de /sst menor que 0.05 (con progreso guardado)', async ({ page }) => {
  await stubExternalServices(page);
  const snapshot = JSON.stringify({ completedIds: trackableIds, updatedAt: new Date().toISOString() });
  await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [storageKey, snapshot] as const);
  await observeCls(page);
  expect(await measureClsOnInduction(page)).toBeLessThan(0.05);
});

/**
 * Alineación: el borde izquierdo del contenido del header (logotipo), del hero (titular) y de la primera
 * tarjeta coinciden (±1px). Corre en ambos proyectos: mobile (360px) y desktop (1280px).
 */
for (const path of ['/', '/sst'] as const) {
  test(`header, hero y primera tarjeta alineados a la izquierda en ${path}`, async ({ page }) => {
    await stubExternalServices(page);
    await page.goto(path);
    if (path === '/sst') await waitForInductionReady(page);
    const leftOf = async (role: 'header' | 'hero' | 'card') => {
      const box = await page.locator(`[data-align="${role}"]`).first().boundingBox();
      expect(box, `[data-align="${role}"] debe existir y ser visible`).not.toBeNull();
      return box?.x ?? Number.NaN;
    };
    const header = await leftOf('header');
    expect(Math.abs((await leftOf('hero')) - header)).toBeLessThanOrEqual(1);
    expect(Math.abs((await leftOf('card')) - header)).toBeLessThanOrEqual(1);
  });
}

/** Contraste WCAG entre dos colores sRGB (#rrggbb). */
function contrastRatio(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (bl ?? 0);
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

/** Colores gráficos (no se usan para texto), con su valor oklch del tema. */
const GRAPHIC_COLORS = [
  'oklch(59.6% 0.145 163.225)', // emerald-600
  'oklch(76.9% 0.188 70.08)', // amber-500
  'oklch(87.1% 0.006 286.286)', // zinc-300
  'oklch(70.5% 0.015 286.067)', // zinc-400
];

/** Valores sRGB de referencia de la escala de Tailwind (los tokens del tema son oklch). */
const ZINC = { '50': '#fafafa', '500': '#71717a', '600': '#52525c', '900': '#18181b' } as const;
const EMERALD = { '600': '#059669', '700': '#047857' } as const;

test('contraste: el texto secundario más claro (zinc-500) y el éxito en texto (emerald-700) pasan AA', () => {
  expect(contrastRatio(ZINC['500'], '#ffffff')).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(ZINC['500'], ZINC['50'])).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(EMERALD['700'], '#ffffff')).toBeGreaterThanOrEqual(4.5);
  // emerald-600 no alcanza AA como texto: se reserva para iconos y puntos (≥ 3:1 para gráficos).
  expect(contrastRatio(EMERALD['600'], '#ffffff')).toBeLessThan(4.5);
  expect(contrastRatio(EMERALD['600'], '#ffffff')).toBeGreaterThanOrEqual(3);
});

for (const route of ROUTES) {
  test(`ningún texto usa colores gráficos (emerald-600, amber-500, zinc-300/400) en ${route.path}`, async ({ page }) => {
    await stubExternalServices(page);
    await page.goto(route.path);
    if (route.path === '/sst') await waitForInductionReady(page);
    const offenders = await page.evaluate((tokens) => {
      // Valores literales del tema (Tailwind solo emite las variables que se usan: un var() ausente heredaría).
      const probe = document.createElement('span');
      document.body.append(probe);
      const graphic = new Set(
        tokens.map((value) => {
          probe.style.color = value;
          return getComputedStyle(probe).color;
        }),
      );
      probe.remove();
      return [...document.querySelectorAll('body *')]
        .filter((el) => !(el instanceof SVGElement))
        .filter((el) => [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== ''))
        .filter((el) => el.closest('[aria-hidden="true"]') === null)
        .filter((el) => graphic.has(getComputedStyle(el).color))
        .map((el) => el.outerHTML.slice(0, 120));
    }, GRAPHIC_COLORS);
    expect(offenders).toEqual([]);
  });
}

/**
 * Solo el CTA dentro de un drawer puede ocupar el ancho completo; en escritorio, ningún otro botón lo hace.
 * Excepción declarada con `data-full-width` (la acción principal de la tarjeta de reporte).
 */
for (const route of ROUTES) {
  test(`1280px: ningún botón fuera de un drawer ocupa el 100% de su contenedor en ${route.path}`, async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'Regla de escritorio (1280px)');
    await stubExternalServices(page);
    await page.goto(route.path);
    if (route.path === '/sst') await waitForInductionReady(page);
    const fullWidth = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-slot="button"]')]
        .filter((el) => el.closest('[role="dialog"], [data-full-width]') === null && el.offsetParent !== null)
        .filter((el) => {
          // El disparador de un tooltip envuelve al botón sin ser su contenedor de layout.
          let parent = el.parentElement;
          while (parent?.dataset['slot'] === 'tooltip-trigger') parent = parent.parentElement;
          if (!parent) return false;
          const style = getComputedStyle(parent);
          const inner = parent.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight);
          return el.getBoundingClientRect().width >= inner - 1;
        })
        .map((el) => `${el.textContent?.trim() ?? ''} — ${el.outerHTML.slice(0, 80)}`),
    );
    expect(fullWidth).toEqual([]);
  });
}

/** Meta de scroll: en 360x740 cada paso cabe en máximo 1,5 pantallas. */
test('móvil: cada paso cabe en 1,5 pantallas como máximo', async ({ page }, testInfo) => {
  test.skip(isDesktop(testInfo), 'Meta del viewport móvil (360x740)');
  for (const step of steps) {
    await gotoInduction(page, `#${step.anchor}`);
    await expect(page.locator(`[data-step-panel="${step.anchor}"]`)).toBeVisible();
    const { height, viewport } = await page.evaluate(() => ({
      height: document.documentElement.scrollHeight,
      viewport: window.innerHeight,
    }));
    expect(height, `paso ${step.anchor}`).toBeLessThanOrEqual(viewport * 1.5);
  }
});

test('escritorio: dos paneles en un solo viewport, sin scroll de página', async ({ page }, testInfo) => {
  test.skip(!isDesktop(testInfo), 'Vista de dos paneles (≥1024px)');
  for (const step of steps) {
    await gotoInduction(page, `#${step.anchor}`);
    const detail = page.getByRole('region', { name: labels.detailRegionLabel });
    // Al aplicar el hash, el panel cambia de actividad (sale la del paso 1 y entra la del paso): se mide
    // cuando ya muestra la primera pendiente del paso, no durante la transición.
    const expected = step.activities.find(isAvailable);
    if (!expected) throw new Error(`El paso ${step.anchor} no tiene actividades publicadas`);
    await expect(detail.getByRole('heading', { level: 2, name: expected.title, exact: true })).toBeVisible();
    const rail = page.locator(`[data-step-panel="${step.anchor}"]`);
    const [railBox, detailBox] = [await rail.boundingBox(), await detail.boundingBox()];
    expect(railBox && detailBox && railBox.x + railBox.width <= detailBox.x).toBe(true);
    const { scrollHeight, innerHeight } = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
    }));
    expect(scrollHeight, `paso ${step.anchor}`).toBeLessThanOrEqual(innerHeight);
  }
});
