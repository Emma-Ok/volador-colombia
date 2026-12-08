import { defineConfig } from 'vitest/config';

/** Pruebas unitarias del frontend (lógica sin DOM: cliente API, mensajes). Las e2e son de Playwright (`tests/e2e`). */
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
  },
});
