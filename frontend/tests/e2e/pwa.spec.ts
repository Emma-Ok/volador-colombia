import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { Actividad, ProgramaTrabajador } from '@volador/shared';
import { CACHE_USUARIO } from '@core/pwa/rutas';
import { textosOffline } from '@core/pwa/textos';
import { actividadHref } from '@modules/sst/lib/capacitacion';
import { sinConexionContent } from '@modules/sst/data/sinConexion.data';
import { TRABAJADOR, esperarPrograma, ingresar, labels, leerPrograma, skipSinApi } from './fixtures';

/**
 * PWA con modo sin conexión (docs/progreso-pwa.md). El service worker solo se registra en el build de producción
 * o en `astro dev` con `PUBLIC_PWA_DEV=true`:
 *
 *   pnpm test:e2e:docker pwa                                                  # build + preview (sin API)
 *   PUBLIC_PWA_DEV=true pnpm dev                                              # y luego, con la API:
 *   PLAYWRIGHT_BASE_URL=http://localhost:4321 pnpm test:e2e:docker pwa
 *
 * Las pruebas con sesión se omiten sin API (`skipSinApi`), corren solo en escritorio y en serie (cambian el
 * estado del trabajador 123456789: lo reinician con `scripts/e2e-db.mjs` antes de empezar).
 */

const RAIZ = join(process.cwd(), '..');
const db = (...args: string[]) => execFileSync('node', [join(RAIZ, 'scripts', 'e2e-db.mjs'), ...args], { encoding: 'utf8' });

/** Espera a que el service worker controle la página (la primera visita lo instala; la recarga ya pasa por él). */
async function conServiceWorker(page: Page): Promise<void> {
  const soportado = await page.evaluate(() => 'serviceWorker' in navigator);
  test.skip(!soportado, 'El navegador no tiene service worker');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  if (!(await page.evaluate(() => navigator.serviceWorker.controller !== null))) await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
}

/** Rutas guardadas en todas las cachés del portal (o en una). */
function rutasGuardadas(page: Page, cache?: string): Promise<string[]> {
  return page.evaluate(async (nombre) => {
    const nombres = nombre ? [nombre] : await caches.keys();
    const rutas: string[] = [];
    for (const n of nombres) {
      if (!(await caches.has(n))) continue;
      for (const r of await (await caches.open(n)).keys()) rutas.push(new URL(r.url).pathname);
    }
    return rutas;
  }, cache);
}

const enOrden = (pt: ProgramaTrabajador): Actividad[] => pt.programa.secciones.flatMap((s) => s.actividades);
const estado = (pt: ProgramaTrabajador, a: Actividad) => pt.estados.find((e) => e.actividadId === a.id);
const disponible = (pt: ProgramaTrabajador, a: Actividad) => estado(pt, a)?.estado !== 'completada' && !estado(pt, a)?.bloqueada;

test.describe('PWA instalable', () => {
  test('manifiesto con inicio en /sst e íconos publicados', async ({ request }) => {
    const res = await request.get('/manifest.webmanifest');
    expect(res.status()).toBe(200);
    const manifiesto = (await res.json()) as { start_url: string; display: string; icons: { src: string; purpose: string }[] };
    expect(manifiesto.start_url).toBe('/sst');
    expect(manifiesto.display).toBe('standalone');
    expect(manifiesto.icons.map((i) => i.purpose)).toContain('maskable');
    for (const icono of manifiesto.icons) expect((await request.get(icono.src)).status(), icono.src).toBe(200);
  });

  test('sin red, una página que no está guardada muestra "Sin conexión" con Reintentar', async ({ page, context }) => {
    await page.goto('/');
    await conServiceWorker(page);
    await context.setOffline(true);
    await page.goto('/sst/ingresar');
    await expect(page.getByRole('heading', { level: 1, name: textosOffline.titulo })).toBeVisible();
    await expect(page.getByRole('button', { name: textosOffline.reintentar })).toBeVisible();
    await context.setOffline(false);
  });

  test('el panel nunca queda en caché', async ({ page }) => {
    await page.goto('/');
    await conServiceWorker(page);
    await page.goto('/admin/ingresar');
    await page.request.get('/api/admin/me').catch(() => null);
    const rutas = await rutasGuardadas(page);
    expect(rutas.filter((r) => r.startsWith('/admin') || r.startsWith('/api/admin'))).toEqual([]);
  });
});

test.describe('Recorrido sin conexión (con API)', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Cambia el estado del trabajador de prueba: solo en escritorio');
    await skipSinApi(page);
  });

  test('la actividad abierta se puede ver sin red y se borra del celular al salir', async ({ page, context }) => {
    db('reiniciar', TRABAJADOR.cedula, TRABAJADOR.fecha);
    await ingresar(page);
    await esperarPrograma(page);
    await conServiceWorker(page);
    const ruta = new URL(page.url()).pathname.replace(/\/$/, '');
    await expect.poll(() => rutasGuardadas(page, CACHE_USUARIO)).toContain(ruta);

    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('[data-programa]')).toBeVisible();
    await expect(page.locator('[data-estado-conexion="sin-red"]')).toContainText(sinConexionContent.sinRed);

    // "Sin conexión" lista lo que se puede abrir sin señal.
    await page.goto('/offline/');
    await expect(page.locator(`[data-paginas-guardadas] a[href="${ruta}"]`)).toBeVisible();

    await context.setOffline(false);
    await page.goto(ruta);
    await esperarPrograma(page);
    await page.locator('[data-account-menu]').getByRole('button').click();
    await page.waitForURL((url) => !url.pathname.startsWith('/sst/actividad'));
    expect(await page.evaluate((nombre) => caches.has(nombre), CACHE_USUARIO)).toBe(false);
  });

  test('"Marcar como firmado" sin señal queda pendiente y se envía solo al volver la red', async ({ page, context }) => {
    db('reiniciar', TRABAJADOR.cedula, TRABAJADOR.fecha);
    await ingresar(page);
    const pt = await leerPrograma(page);
    const deDescarga = enOrden(pt).find((a) => a.tipo === 'formato' && !a.formatoId && disponible(pt, a));
    test.skip(!deDescarga, 'El programa no tiene un formato de descarga pendiente');
    if (!deDescarga) return;

    await page.goto(actividadHref(deDescarga.id));
    await esperarPrograma(page);
    await context.setOffline(true);
    await page.getByRole('button', { name: labels.confirm.document, exact: true }).locator('visible=true').click();
    const indicador = page.locator('[data-estado-conexion]');
    await expect(indicador).toHaveAttribute('data-pendientes', '1');
    await expect(indicador).toContainText(sinConexionContent.pendientes.replace('{n}', '1'));

    await context.setOffline(false);
    await expect(indicador).toHaveCount(0, { timeout: 30_000 });
    await expect(page.locator(`#actividad-${deDescarga.id}`)).toHaveAttribute('data-state', 'done');
    expect((await leerPrograma(page)).progreso.completadas).toBe(pt.progreso.completadas + 1);
  });

  test('el video sin señal avisa que la necesita (no se reproduce ni se guarda)', async ({ page, context }) => {
    db('reiniciar', TRABAJADOR.cedula, TRABAJADOR.fecha);
    await ingresar(page);
    const pt = await leerPrograma(page);
    const conVideo = enOrden(pt).find((a) => (a.tipo === 'video' || a.tipo === 'modulo') && !estado(pt, a)?.bloqueada);
    test.skip(!conVideo, 'No hay un video desbloqueado tras el reinicio');
    if (!conVideo) return;

    await page.goto(actividadHref(conVideo.id));
    await esperarPrograma(page);
    test.skip((await page.locator('[data-video-stage]').count()) === 0, 'El módulo no muestra el video en su primer paso');
    await context.setOffline(true);
    await expect(page.locator('[data-video-sin-senal]')).toContainText(sinConexionContent.video.titulo);
    expect((await rutasGuardadas(page)).filter((r) => /\.(mp4|webm|m3u8|m4s|ts)$/.test(r))).toEqual([]);
    await context.setOffline(false);
    await expect(page.locator('[data-video-sin-senal]')).toHaveCount(0);
  });
});
