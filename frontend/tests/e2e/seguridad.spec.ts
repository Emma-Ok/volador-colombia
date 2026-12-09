import { expect, test } from '@playwright/test';
import { blockingViolations, ocultarBarraDev, stubExternalServices } from './fixtures';

/**
 * Endurecimiento (feat/qa-hardening): cabeceras de seguridad en estáticos y en páginas del Worker, robots.txt,
 * página de privacidad (Ley 1581) y su enlace en el pie. Con `astro preview` (build de producción) la CSP está
 * activa: las páginas deben funcionar sin errores de CSP en la consola.
 */

const CABECERAS = ['x-frame-options', 'x-content-type-options', 'referrer-policy', 'permissions-policy', 'strict-transport-security'];

test('las páginas responden con las cabeceras de seguridad y la CSP no rompe la página', async ({ page }) => {
  const errores: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && /Content Security Policy|CSP/i.test(m.text())) errores.push(m.text());
  });
  await stubExternalServices(page);
  for (const ruta of ['/', '/sst/capacitaciones', '/privacidad']) {
    const res = await page.goto(ruta);
    expect(res?.status()).toBe(200);
    const headers = res?.headers() ?? {};
    for (const nombre of CABECERAS) expect(headers[nombre], `${nombre} en ${ruta}`).toBeTruthy();
    if (!process.env['PLAYWRIGHT_BASE_URL']?.includes('localhost:4321')) {
      // En `astro dev` la CSP se omite (scripts de Vite); en el build sí va.
      expect(headers['content-security-policy']).toContain("frame-ancestors 'self'");
    }
  }
  expect(errores).toEqual([]);
});

test('el HTML (portada y 404) lleva no-transform: Cloudflare no le inyecta el script de Web Analytics', async ({ request }) => {
  for (const [ruta, estado] of [
    ['/', 200],
    ['/no-existe-esta-pagina', 404],
  ] as const) {
    const res = await request.get(ruta, { headers: { accept: 'text/html' } });
    expect(res.status(), ruta).toBe(estado);
    expect(res.headers()['cache-control'], ruta).toMatch(/(^|,)\s*no-transform\s*(,|$)/i);
    expect(await res.text(), ruta).not.toContain('cloudflareinsights');
  }
});

test('robots.txt existe y bloquea las rutas privadas', async ({ request }) => {
  const res = await request.get('/robots.txt');
  expect(res.status()).toBe(200);
  expect(await res.text()).toMatch(/Disallow: \/(admin)?/);
});

test('privacidad: texto base marcado como pendiente de revisión legal, enlazado desde el pie y accesible', async ({ page }) => {
  await stubExternalServices(page);
  await ocultarBarraDev(page);
  await page.goto('/');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Privacidad' }).click();
  await expect(page).toHaveURL(/\/privacidad\/?$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Tratamiento de datos personales' })).toBeVisible();
  await expect(page.locator('[data-pendiente-legal]')).toContainText('PENDIENTE DE REVISIÓN LEGAL');
  expect(await blockingViolations(page)).toEqual([]);
});
