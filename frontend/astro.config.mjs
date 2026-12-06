// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  // URL pública (Cloudflare Workers). La usa el visor de Office de los formatos Word/Excel, que descarga el
  // archivo desde internet (`import.meta.env.SITE`). `PUBLIC_SITE_URL` la cambia para otro dominio.
  site: process.env['PUBLIC_SITE_URL'] ?? 'https://volador-colombia.emmanuel-bustamante.workers.dev',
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
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
    server: {
      // Hot reload dentro de Docker en Windows/macOS (volúmenes sin eventos inotify).
      watch: { usePolling: process.env['CHOKIDAR_USEPOLLING'] === 'true' },
    },
  },
});
