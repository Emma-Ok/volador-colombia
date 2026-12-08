import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = (ruta: string) => fileURLToPath(new URL(`./src/${ruta}`, import.meta.url));

/**
 * Pruebas unitarias del frontend (lógica sin DOM: cliente API, mensajes, rutas del service worker y cola sin
 * conexión). Las e2e son de Playwright (`tests/e2e`). Mismos alias que `tsconfig.json`.
 */
export default defineConfig({
  resolve: {
    alias: { '@core': src('core'), '@modules': src('modules'), '@app/modules.config': src('modules.config.ts') },
  },
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
  },
});
