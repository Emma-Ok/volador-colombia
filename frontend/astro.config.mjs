// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  // URL pública (Cloudflare Workers). La usa el visor de Office de los formatos Word/Excel, que descarga el
  // archivo desde internet (`import.meta.env.SITE`). `PUBLIC_SITE_URL` la cambia para otro dominio.
  site: process.env['PUBLIC_SITE_URL'] ?? 'https://volador-colombia.emmanuel-bustamante.workers.dev',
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
