import type { APIRoute } from 'astro';
import { site } from '@core/config/site';

export const prerender = true;

/**
 * Manifiesto de la PWA (instalable en el celular). Abre en `/sst`: el trabajador entra directo a su recorrido (un
 * contratista con sesión pasa solo a `/contratistas`). Los íconos salen de `scripts/iconos-pwa.mjs`.
 */
export const GET: APIRoute = () => {
  const manifiesto = {
    name: `${site.name} · Inducción SST`,
    short_name: 'Volador SST',
    description: site.description,
    lang: site.lang,
    dir: 'ltr',
    start_url: '/sst',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#ffffff',
    theme_color: site.themeColor,
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  return new Response(JSON.stringify(manifiesto), { headers: { 'content-type': 'application/manifest+json; charset=utf-8' } });
};
