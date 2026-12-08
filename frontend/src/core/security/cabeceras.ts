/**
 * Cabeceras de seguridad del portal: una sola definición para las respuestas del Worker (middleware, páginas
 * SSR y `/api/*`) y para los archivos estáticos (`_headers`, que genera `astro.config.mjs` al compilar).
 *
 * CSP:
 * - `frame-src`: visores embebidos de los formatos (Google Drive/Docs, Canva y el visor de Office). Agregar
 *   aquí cualquier nuevo origen embebido.
 * - `frame-ancestors 'self'`: nadie fuera del portal puede enmarcarlo (clickjacking); el propio portal sí (vista
 *   previa del PDF del certificado en un iframe).
 * - `script-src`/`style-src` con `'unsafe-inline'`: Astro inserta scripts y estilos en línea para hidratar las
 *   islas. Pendiente: pasar a hashes con `security.csp` de Astro (ver la auditoría).
 * - `img-src`/`media-src` https: los videos vienen de `cursos.video_url` (servidor externo). Cloudflare Stream
 *   (`VIDEO_PROVIDER=stream`): iframe en `frame-src` y su SDK en `script-src`.
 * - `connect-src` *.cloudflarestream.com: hls.js descarga el manifiesto y los segmentos HLS de Stream (reproductor
 *   propio; el video va a `blob:` por Media Source).
 * - `connect-src` upload.videodelivery.net: el gestor de videos del panel sube el archivo directo a Cloudflare
 *   Stream (URL de un solo uso que entrega el backend); nunca pasa por el Worker.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://embed.videodelivery.net",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "media-src 'self' blob: https:",
  "connect-src 'self' https://upload.videodelivery.net https://*.cloudflarestream.com",
  "frame-src 'self' https://drive.google.com https://docs.google.com https://www.canva.com https://view.officeapps.live.com https://iframe.videodelivery.net",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

export const CABECERAS_SEGURIDAD: Readonly<Record<string, string>> = {
  'Content-Security-Policy': CSP,
  'X-Frame-Options': 'SAMEORIGIN',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

/** QA y cualquier ambiente que no sea producción: fuera de los buscadores. */
export const NOINDEX = 'noindex, nofollow';

export function esProduccion(deployEnv: string | undefined): boolean {
  return (deployEnv ?? 'production') === 'production';
}

/**
 * Aplica las cabeceras a una respuesta (sin pisar las que ya trae, p. ej. el `Referrer-Policy: same-origin` del
 * panel). `conCsp: false` en desarrollo (el servidor de Vite usa scripts propios).
 */
export function aplicarCabeceras(response: Response, opciones: { readonly conCsp: boolean; readonly noindex: boolean }): Response {
  let destino = response;
  try {
    destino.headers.set('X-Content-Type-Options', 'nosniff');
  } catch {
    // Respuesta con headers inmutables (p. ej. un `fetch`): se copia.
    destino = new Response(response.body, response);
  }
  for (const [nombre, valor] of Object.entries(CABECERAS_SEGURIDAD)) {
    if (!opciones.conCsp && nombre === 'Content-Security-Policy') continue;
    if (!destino.headers.has(nombre)) destino.headers.set(nombre, valor);
  }
  if (opciones.noindex) destino.headers.set('X-Robots-Tag', NOINDEX);
  return destino;
}

/** Contenido de `_headers` (Cloudflare) para los archivos estáticos. */
export function archivoHeaders(opciones: { readonly noindex: boolean }): string {
  const lineas = Object.entries(CABECERAS_SEGURIDAD).map(([nombre, valor]) => `  ${nombre}: ${valor}`);
  if (opciones.noindex) lineas.push(`  X-Robots-Tag: ${NOINDEX}`);
  return [
    '# Generado al compilar por astro.config.mjs desde src/core/security/cabeceras.ts (no editar a mano).',
    '/_astro/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    // El service worker se revisa en cada visita (una versión nueva se instala al siguiente ingreso).
    '/sw.js',
    '  Cache-Control: no-cache',
    '',
    '/*',
    ...lineas,
    '',
  ].join('\n');
}
