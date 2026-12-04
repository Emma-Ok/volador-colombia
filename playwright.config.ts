import { defineConfig } from '@playwright/test';

const PORT = 4321;
const isCI = Boolean(process.env['CI']);
/** `PLAYWRIGHT_BASE_URL=https://…` corre las pruebas contra un sitio ya desplegado (sin build ni preview local). */
const remoteBaseUrl = process.env['PLAYWRIGHT_BASE_URL'];

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: remoteBaseUrl ?? `http://localhost:${PORT}`,
    locale: 'es-CO',
    trace: 'retain-on-failure',
  },
  // Sin `webServer` cuando se prueba un sitio desplegado.
  ...(remoteBaseUrl
    ? {}
    : {
        webServer: {
          // `--ignore-lock`: Astro 7 pasa `preview` a background cuando detecta un agente de IA,
          // y Playwright necesita el proceso en primer plano (sin efecto en una terminal normal).
          command: `pnpm build && pnpm preview --port ${PORT} --ignore-lock`,
          url: `http://localhost:${PORT}`,
          reuseExistingServer: !isCI,
          timeout: 180_000,
        },
      }),
  projects: [
    {
      name: 'mobile',
      use: {
        browserName: 'chromium',
        viewport: { width: 360, height: 740 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: 'desktop',
      use: {
        browserName: 'chromium',
        viewport: { width: 1280, height: 800 },
      },
    },
  ],
});
