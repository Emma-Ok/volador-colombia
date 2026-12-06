import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { site } from '@core/config/site';
import type { Activity } from '@modules/sst/domain/types';
import { getActivityOrder } from '@modules/sst/lib/activity-order';
import { computeStepProgress, formatTemplate } from '@modules/sst/services/progress';
import {
  ROUTES,
  activityNav,
  first,
  gotoInduction,
  isDesktop,
  labels,
  program,
  quickLinks,
  sectionTrigger,
  steps,
  stubExternalServices,
  taskRow,
  waitForInductionReady,
} from './fixtures';

const order: readonly Activity[] = getActivityOrder(program);
const lastStep = first([...steps].reverse(), 'pasos');

/** Título de la actividad visible en el detalle: panel (escritorio) o hoja (móvil). */
function detailHeading(page: Page, testInfo: TestInfo, title: string): Locator {
  const scope = isDesktop(testInfo)
    ? page.getByRole('region', { name: labels.detailRegionLabel })
    : page.getByRole('dialog');
  return scope.getByRole('heading', { name: title, exact: true });
}

function position(index: number): string {
  return formatTemplate(labels.navigation.positionTemplate, { index: index + 1, total: order.length });
}

async function expectAt(page: Page, testInfo: TestInfo, index: number): Promise<void> {
  const activity = first(order.slice(index), `la actividad ${index}`);
  await expect(detailHeading(page, testInfo, activity.title)).toBeVisible();
  await expect(activityNav(page).locator('[data-activity-position]')).toHaveText(position(index));
  await expect(page).toHaveURL(new RegExp(`[?&]a=${activity.id}(&|#|$)`));
}

test.describe('Panel lateral', () => {
  test('una sola zona de scroll y contadores de sección completos', async ({ page }) => {
    await gotoInduction(page);
    const zone = page.locator('[data-sidebar-scroll]');
    const nested = await zone.evaluate((el) =>
      [...el.querySelectorAll('*')].filter((node) => ['auto', 'scroll'].includes(getComputedStyle(node).overflowY)).length,
    );
    expect(nested).toBe(0);
    const zoneRight = await zone.evaluate((el) => el.getBoundingClientRect().left + el.clientWidth);
    for (const step of steps) {
      const counter = sectionTrigger(page, step).locator('[data-section-counter]');
      const total = computeStepProgress(step, []).total;
      await expect(counter).toHaveText(`0/${total}`);
      const clipped = await counter.evaluate((el) => el.scrollWidth > el.clientWidth);
      expect(clipped, `contador de ${step.anchor}`).toBe(false);
      const box = await counter.boundingBox();
      expect(box).not.toBeNull();
      // Nunca queda debajo de la barra de scroll.
      if (box) expect(box.x + box.width).toBeLessThanOrEqual(zoneRight + 0.5);
    }
  });

  test('plegar y desplegar una sección cambia aria-expanded y persiste al recargar', async ({ page }) => {
    await gotoInduction(page);
    const header = sectionTrigger(page, lastStep);
    const before = await header.getAttribute('aria-expanded');
    const after = before === 'true' ? 'false' : 'true';
    await header.click();
    await expect(header).toHaveAttribute('aria-expanded', after);
    await page.reload();
    await waitForInductionReady(page);
    await expect(header).toHaveAttribute('aria-expanded', after);
    // Y de vuelta.
    await header.click();
    await expect(header).toHaveAttribute('aria-expanded', before ?? 'false');
  });

  test('escritorio: contraer el panel muestra el rail, persiste y se revierte con [', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'Panel contraíble solo desde 1024px');
    await gotoInduction(page);
    const aside = page.locator('aside[data-collapsed]');
    await page.getByRole('button', { name: labels.sidebar.collapse }).click();
    await expect(aside).toHaveAttribute('data-collapsed', 'true');
    await expect(page.locator('[data-sidebar-rail]')).toBeVisible();
    await expect(page.getByRole('progressbar', { name: labels.progressAriaLabel })).toBeVisible();
    for (const link of quickLinks) {
      await expect(page.getByRole('link', { name: link.title, exact: true })).toHaveAttribute('href', link.href);
    }
    // El detalle ocupa el espacio liberado.
    const box = await aside.boundingBox();
    expect(box?.width ?? 999).toBeLessThan(80);

    await page.reload();
    await waitForInductionReady(page);
    await expect(aside).toHaveAttribute('data-collapsed', 'true');

    await page.locator('body').press('[');
    await expect(aside).toHaveAttribute('data-collapsed', 'false');
    await expect(page.getByRole('button', { name: labels.sidebar.collapse })).toBeVisible();
  });

  test('las tarjetas Reportar y Biblioteca navegan a sus rutas', async ({ page }) => {
    for (const link of quickLinks) {
      await gotoInduction(page);
      const nav = page.getByRole('navigation', { name: labels.headerLinksLabel });
      await nav.getByRole('link', { name: link.title }).click();
      await expect(page).toHaveURL(new RegExp(`${link.href}/?$`));
    }
  });
});

test.describe('Anterior / Siguiente', () => {
  test(`recorre las ${order.length} actividades en orden y se deshabilita en los extremos`, async ({ page }, testInfo) => {
    // Todas las actividades están publicadas (Orden #08.1): el recorrido las incluye todas, en orden de datos.
    expect(order.map((a) => a.id)).toEqual(steps.flatMap((s) => s.activities.map((a) => a.id)));
    await gotoInduction(page);
    await taskRow(page, first(order, 'actividades')).click();
    const nav = activityNav(page);
    const prev = nav.getByRole('button', { name: labels.navigation.previous, exact: true });
    const next = nav.getByRole('button', { name: labels.navigation.next, exact: true });

    await expectAt(page, testInfo, 0);
    await expect(prev).toBeDisabled();
    for (let i = 1; i < order.length; i++) {
      await next.click();
      await expectAt(page, testInfo, i);
    }
    // Último: sin completar todo no hay "Finalizar": "Siguiente" queda deshabilitado.
    await expect(next).toBeDisabled();
    await expect(nav.getByRole('button', { name: labels.navigation.finish })).toHaveCount(0);
    await expect(prev).toBeEnabled();

    // Y de vuelta al inicio.
    for (let i = order.length - 2; i >= 0; i--) {
      await prev.click();
      await expectAt(page, testInfo, i);
    }
    await expect(prev).toBeDisabled();
  });

  test('escritorio: ←/→ y j/k cambian de actividad y se anuncian', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'Atajos de teclado de escritorio');
    await gotoInduction(page);
    await taskRow(page, first(order, 'actividades')).click();
    await expectAt(page, testInfo, 0);
    await page.keyboard.press('ArrowRight');
    await expectAt(page, testInfo, 1);
    await page.keyboard.press('j');
    await expectAt(page, testInfo, 2);
    await page.keyboard.press('k');
    await expectAt(page, testInfo, 1);
    await page.keyboard.press('ArrowLeft');
    await expectAt(page, testInfo, 0);
    // En el primero, ← no hace nada.
    await page.keyboard.press('ArrowLeft');
    await expectAt(page, testInfo, 0);
    const second = first(order.slice(1), 'actividades');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-nav-announcer]')).toHaveText(
      formatTemplate(labels.navigation.announceTemplate, { index: 2, total: order.length, title: second.title }),
    );
  });

  test('navegar abre la sección de la actividad en el panel lateral', async ({ page }, testInfo) => {
    await gotoInduction(page);
    const firstOfStep2 = first(steps[1]?.activities ?? [], 'actividades del paso 2');
    const lastOfStep1 = first([...(steps[0]?.activities ?? [])].reverse(), 'actividades del paso 1');
    // Se pliega la sección 2 y se navega desde la última del paso 1.
    const header2 = sectionTrigger(page, first(steps.slice(1), 'paso 2'));
    if ((await header2.getAttribute('aria-expanded')) === 'true') await header2.click();
    await expect(header2).toHaveAttribute('aria-expanded', 'false');
    await taskRow(page, lastOfStep1).click();
    await activityNav(page).getByRole('button', { name: labels.navigation.next, exact: true }).click();
    await expect(detailHeading(page, testInfo, firstOfStep2.title)).toBeVisible();
    await expect(header2).toHaveAttribute('aria-expanded', 'true');
    await expect(taskRow(page, firstOfStep2)).toBeAttached();
  });
});

test.describe('Movimiento reducido', () => {
  test.use({ reducedMotion: 'reduce' });

  test('sin errores y con la navegación funcionando', async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await gotoInduction(page);
    await taskRow(page, first(order, 'actividades')).click();
    const next = activityNav(page).getByRole('button', { name: labels.navigation.next, exact: true });
    await next.click();
    await expectAt(page, testInfo, 1);
    await next.click();
    await expectAt(page, testInfo, 2);
    if (isDesktop(testInfo)) {
      const header = sectionTrigger(page, lastStep);
      const before = await header.getAttribute('aria-expanded');
      await header.click();
      await expect(header).not.toHaveAttribute('aria-expanded', before ?? '');
      await page.getByRole('button', { name: labels.sidebar.collapse }).click();
      await expect(page.locator('[data-sidebar-rail]')).toBeVisible();
    }
    expect(errors).toEqual([]);
  });
});

test.describe('Pie de página', () => {
  for (const route of ROUTES) {
    test(`una sola línea con marca y copyright, sin enlaces, en ${route.path}`, async ({ page }) => {
      await stubExternalServices(page);
      await page.goto(route.path);
      const footer = page.getByRole('contentinfo');
      await expect(footer).toBeVisible();
      await expect(footer.getByRole('link')).toHaveCount(0);
      const year = new Date().getFullYear();
      // Texto legible (sin lo decorativo `aria-hidden`: monograma y separador).
      const text = await footer.evaluate((el) => {
        const parts: string[] = [];
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (node.parentElement?.closest('[aria-hidden="true"]')) continue;
          parts.push(node.textContent ?? '');
        }
        return parts.join(' ').replace(/\s+/g, ' ').trim();
      });
      expect(text).toBe(`${site.name} © ${year} ${site.legalName}`);
      // Una sola fila.
      const box = await footer.boundingBox();
      expect(box?.height ?? 999).toBeLessThan(route.path === '/sst' ? 200 : 64);
    });
  }
});
