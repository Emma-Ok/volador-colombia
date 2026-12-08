import { expect, test } from '@playwright/test';
import { adminContent } from '@modules/admin/data/admin.data';
import { skipSinApi } from './fixtures';

/**
 * Destino del enlace del correo del admin (`/admin/auth/confirmar`) contra la API real (`pnpm dev`):
 *
 *   PLAYWRIGHT_BASE_URL=http://localhost:4321 pnpm test:e2e:docker admin-enlace
 *
 * El canje válido necesita un correo real (prueba manual, ver docs/02-como-probarlo.md). Aquí: enlaces vencidos,
 * usados o manipulados nunca crean sesión ni redirigen fuera del portal.
 */

const { confirmar, routes } = adminContent;

test.describe('Enlace mágico del admin', () => {
  test.beforeEach(async ({ page }) => skipSinApi(page));

  const casos = [
    // Supabase redirige así cuando el enlace venció o ya se usó (sin `code`).
    '/admin/auth/confirmar?solicitud=00000000-0000-4000-8000-000000000001&error=access_denied&error_code=otp_expired',
    // Solicitud inexistente (o ya usada: se borra al canjearla).
    '/admin/auth/confirmar?solicitud=00000000-0000-4000-8000-000000000002&code=11111111-2222-4333-8444-555555555555',
    // Redirect malicioso: cualquier destino de la URL se ignora.
    '/admin/auth/confirmar?solicitud=00000000-0000-4000-8000-000000000003&code=11111111-2222-4333-8444-555555555555&next=https://evil.example&redirect_to=//evil.example',
    '/admin/auth/confirmar?solicitud=https://evil.example&code=x',
  ];

  for (const url of casos) {
    test(`inválido → mensaje claro y "Pedir un nuevo enlace", sin cookie ni redirección: ${url.split('?')[1]?.slice(0, 60)}`, async ({
      page,
      request,
    }) => {
      const res = await request.get(url, { maxRedirects: 0 });
      expect(res.status()).toBe(401);
      expect(res.headers()['location']).toBeUndefined();
      expect(res.headers()['set-cookie'] ?? '').not.toContain('sst_admin');
      expect(res.headers()['referrer-policy']).toBe('no-referrer');
      expect(res.headers()['x-robots-tag']).toContain('noindex');
      expect(await res.text()).not.toContain('http-equiv="refresh"');

      await page.goto(url);
      await expect(page.getByRole('heading', { name: confirmar.invalidTitle })).toBeVisible();
      const boton = page.getByRole('link', { name: confirmar.newLink });
      await expect(boton).toHaveAttribute('href', routes.ingresar);
      await boton.click();
      await expect(page).toHaveURL(new RegExp(`${routes.ingresar}$`));
    });
  }
});
