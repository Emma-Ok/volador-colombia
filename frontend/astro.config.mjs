// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { readdir, writeFile } from 'node:fs/promises';
import { unstable_readConfig } from 'wrangler';
import { archivoHeaders, esProduccion, rutasDePaginas } from './src/core/security/cabeceras.ts';
import { serviceWorker } from './integraciones/service-worker.mjs';

// Variables públicas del ambiente que se compila (`CLOUDFLARE_ENV=qa` → `env.qa` de wrangler.jsonc; sin ella,
// producción). Una variable ya definida en el proceso tiene prioridad (p. ej. PUBLIC_SITE_URL de un túnel).
// Vite las expone como `import.meta.env.PUBLIC_*`.
const cloudflareEnv = process.env['CLOUDFLARE_ENV'];
const wranglerVars = unstable_readConfig(
  { config: new URL('./wrangler.jsonc', import.meta.url).pathname, ...(cloudflareEnv ? { env: cloudflareEnv } : {}) },
  { hideWarnings: true },
).vars;
for (const nombre of ['PUBLIC_SITE_URL', 'PUBLIC_DEPLOY_ENV']) {
  const valor = wranglerVars[nombre];
  if (process.env[nombre] === undefined && typeof valor === 'string') process.env[nombre] = valor;
}
const deployEnv = process.env['PUBLIC_DEPLOY_ENV'];
const siteUrl = process.env['PUBLIC_SITE_URL'];
if (!siteUrl) throw new Error('Falta PUBLIC_SITE_URL (vars de frontend/wrangler.jsonc)');

/**
 * `_headers` de los archivos estáticos con las mismas cabeceras de seguridad que el middleware, y `no-transform`
 * en las páginas HTML prerenderizadas (no pasan por el middleware).
 */
const cabecerasEstaticas = {
  name: 'volador:cabeceras-estaticas',
  hooks: {
    /** @param {{ dir: URL }} options */
    'astro:build:done': async ({ dir }) => {
      const archivos = await readdir(dir, { recursive: true });
      const paginasHtml = rutasDePaginas(archivos.filter((archivo) => archivo.endsWith('.html')));
      await writeFile(new URL('./_headers', dir), archivoHeaders({ noindex: !esProduccion(deployEnv), paginasHtml }));
    },
  },
};

// https://astro.build/config
export default defineConfig({
  // URL pública del ambiente (vars de wrangler.jsonc). La usa el visor de Office de los formatos Word/Excel, que
  // descarga el archivo desde internet (`import.meta.env.SITE`).
  site: siteUrl,
  // Worker en modo servidor: las páginas de contenido siguen siendo estáticas (`export const prerender = true`);
  // solo `/api/*` (proxy al Worker `volador-api`) y las pantallas con sesión se renderizan bajo demanda.
  output: 'server',
  adapter: cloudflare({
    // Prerender en Node, como antes del adapter: `core/lib/publicAsset.ts` lee `public/` con `node:fs` al compilar.
    prerenderEnvironment: 'node',
    // Imágenes optimizadas al compilar con sharp (igual que el sitio estático); sin binding de Cloudflare Images.
    imageService: 'compile',
  }),
  // Sin sesiones de Astro (evita aprovisionar un KV): la sesión del trabajador vive en el backend (cookie + tabla `sesiones`).
  session: false,
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  integrations: [react(), cabecerasEstaticas, serviceWorker()],
  vite: {
    plugins: [tailwindcss()],
    server: {
      // Hot reload dentro de Docker en Windows/macOS (volúmenes sin eventos inotify).
      watch: { usePolling: process.env['CHOKIDAR_USEPOLLING'] === 'true' },
    },
  },
});
