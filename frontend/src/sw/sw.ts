import { estrategiaDe, MENSAJE_LIMPIAR, PREFIJO_CACHE_ESTATICO, type Estrategia } from '../core/pwa/rutas';
import { guardadaYActualizada, paginaOffline, primeroCache, soloRed } from './estrategias';
import { apiRedPrimero, entrada, limpiar, paginaUsuario, pdfCachePrimero, pdfSwr } from './usuario';

/**
 * Service worker del portal (escrito a mano, ver docs/progreso-pwa.md). Lo compila esbuild a `/sw.js`
 * (`integraciones/service-worker.mjs`). Qué se guarda lo decide `estrategiaDe` (lista de permitidos): el panel,
 * el login y los POST nunca pasan por la caché.
 */
const sw = self as unknown as ServiceWorkerGlobalScope;
const CACHE_ESTATICO = `${PREFIJO_CACHE_ESTATICO}${VERSION_SW}`;

sw.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_ESTATICO)
      .then((cache) => cache.addAll(PRECACHE_SW.map((ruta) => new Request(ruta, { cache: 'no-cache' }))))
      .then(() => sw.skipWaiting()),
  );
});

/** Al activar una versión nueva: fuera las cachés de archivos de despliegues anteriores. */
async function borrarEstaticosViejos(): Promise<void> {
  const nombres = await caches.keys();
  await Promise.all(nombres.filter((n) => n.startsWith(PREFIJO_CACHE_ESTATICO) && n !== CACHE_ESTATICO).map((n) => caches.delete(n)));
}

sw.addEventListener('activate', (event) => {
  event.waitUntil(borrarEstaticosViejos().then(() => sw.clients.claim()));
});

function responder(estrategia: Estrategia, event: FetchEvent): Promise<Response> | null {
  switch (estrategia.tipo) {
    case 'estatico':
      return primeroCache(event.request, CACHE_ESTATICO, { revalidar: !estrategia.conHash });
    case 'pagina-publica':
      return guardadaYActualizada(event, CACHE_ESTATICO).catch(() => paginaOffline());
    case 'pagina-red':
      return soloRed(event.request);
    case 'pagina-usuario':
      return paginaUsuario(event, estrategia.audiencia);
    case 'entrada':
      return entrada(event, estrategia.audiencia);
    case 'api-red-primero':
      return apiRedPrimero(event);
    case 'pdf-cache-primero':
      return pdfCachePrimero(event);
    case 'pdf-swr':
      return pdfSwr(event);
    case 'red':
      return null;
  }
}

/** Cierre de sesión o ingreso de otra persona: fuera lo guardado y lo que venía en camino. */
sw.addEventListener('message', (event) => {
  const datos: unknown = event.data;
  if (typeof datos === 'object' && datos !== null && 'tipo' in datos && datos.tipo === MENSAJE_LIMPIAR) event.waitUntil(limpiar());
});

sw.addEventListener('fetch', (event) => {
  const { request } = event;
  const estrategia = estrategiaDe({ url: new URL(request.url), method: request.method, mode: request.mode, origen: sw.location.origin });
  const respuesta = responder(estrategia, event);
  if (respuesta) event.respondWith(respuesta);
});
