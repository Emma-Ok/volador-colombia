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

/**
 * `no-transform` en el HTML: Cloudflare no lo modifica al servirlo. Así no inyecta el script de Web Analytics
 * (`static.cloudflareinsights.com/beacon.min.js`, "Automatic setup" de la zona), que la CSP bloquea y ensucia la
 * consola. Solo HTML: los assets (`/_astro/*`, `sw.js`, imágenes) conservan su política de caché.
 */
export const NO_TRANSFORM = 'no-transform';

/**
 * Política de caché de los estáticos HTML (la que Cloudflare pone por defecto: revalidar siempre). Al fijar
 * `Cache-Control` en `_headers` se reemplaza la del sistema, así que se repite completa más `no-transform`.
 */
const CACHE_HTML_ESTATICO = 'public, max-age=0, must-revalidate';

/** Íconos, imágenes y formatos de descarga (`public/`): casi nunca cambian, pero conservan su nombre. */
const PUBLICOS_SIN_HASH = ['/docs/*', '/icons/*', '/images/*'];
const CACHE_PUBLICOS = 'public, max-age=86400';

/** Suma `no-transform` a un `Cache-Control` sin cambiar el resto de la política (o lo deja solo si no había). */
export function conNoTransform(cacheControl: string | null): string {
  const actual = cacheControl?.trim() ?? '';
  if (actual === '') return NO_TRANSFORM;
  const directivas = actual.split(',').map((d) => d.trim().toLowerCase());
  return directivas.includes(NO_TRANSFORM) ? actual : `${actual}, ${NO_TRANSFORM}`;
}

function esHtml(response: Response): boolean {
  return (response.headers.get('Content-Type') ?? '').toLowerCase().startsWith('text/html');
}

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
  if (esHtml(destino)) destino.headers.set('Cache-Control', conNoTransform(destino.headers.get('Cache-Control')));
  return destino;
}

/**
 * Rutas de las páginas prerenderizadas a partir de sus archivos (`build.format: 'directory'`): `index.html` → `/`,
 * `privacidad/index.html` → `/privacidad` y `/privacidad/` (se sirve con y sin la barra final). Otros `.html`:
 * `404.html` → `/404` (la ruta con la que lo sirven los estáticos y la que pide el adapter para cualquier página
 * inexistente) y `/404.html`.
 */
export function rutasDePaginas(archivosHtml: readonly string[]): string[] {
  const rutas = archivosHtml.flatMap((archivo) => {
    const limpio = archivo.replaceAll('\\', '/').replace(/^\/+/, '');
    if (limpio === 'index.html') return ['/'];
    if (!limpio.endsWith('/index.html')) return [`/${limpio.slice(0, -'.html'.length)}`, `/${limpio}`];
    const ruta = `/${limpio.slice(0, -'/index.html'.length)}`;
    return [ruta, `${ruta}/`];
  });
  // Por código de carácter (no `localeCompare`): el orden de `_headers` no depende del idioma del equipo que compila.
  return [...new Set(rutas)].sort((a, b) => (a < b ? -1 : 1));
}

/**
 * Contenido de `_headers` (Cloudflare) para los archivos estáticos. `paginasHtml`: rutas de las páginas
 * prerenderizadas (`rutasDePaginas`), que llevan `no-transform`; ninguna coincide con `/_astro/*` ni `/sw.js`.
 */
export function archivoHeaders(opciones: { readonly noindex: boolean; readonly paginasHtml?: readonly string[] }): string {
  const lineas = Object.entries(CABECERAS_SEGURIDAD).map(([nombre, valor]) => `  ${nombre}: ${valor}`);
  if (opciones.noindex) lineas.push(`  X-Robots-Tag: ${NOINDEX}`);
  const paginas = (opciones.paginasHtml ?? []).flatMap((ruta) => [ruta, `  Cache-Control: ${conNoTransform(CACHE_HTML_ESTATICO)}`, '']);
  return [
    '# Generado al compilar por astro.config.mjs desde src/core/security/cabeceras.ts (no editar a mano).',
    '/_astro/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    // Sin hash en el nombre: un día en el navegador (el service worker los confirma al guardarlos).
    ...PUBLICOS_SIN_HASH.flatMap((ruta) => [ruta, `  Cache-Control: ${CACHE_PUBLICOS}`, '']),
    // El service worker se revisa en cada visita (una versión nueva se instala al siguiente ingreso).
    '/sw.js',
    '  Cache-Control: no-cache',
    '',
    ...paginas,
    '/*',
    ...lineas,
    '',
  ].join('\n');
}
