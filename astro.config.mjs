// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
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
