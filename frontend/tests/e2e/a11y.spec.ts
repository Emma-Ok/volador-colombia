import { expect, test } from '@playwright/test';
import { ROUTES, blockingViolations, stubExternalServices } from './fixtures';

// El recorrido /sst (con sesión) se audita en programa.spec.ts.

// Las entradas escalonadas animan la opacidad: sin movimiento, axe mide el contraste del estado final.
test.use({ reducedMotion: 'reduce' });

for (const route of ROUTES) {
  test(`sin violaciones serious/critical en ${route.path}`, async ({ page }) => {
    await stubExternalServices(page);
    await page.goto(route.path);
    expect(await blockingViolations(page)).toEqual([]);
  });
}
