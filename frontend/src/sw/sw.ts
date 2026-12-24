import { estrategiaDe, MENSAJE_LIMPIAR, type Estrategia } from '../core/pwa/rutas';
import { archivoConHash, archivoSinHash, borrarEstaticosViejos } from './estaticos';
import { CACHE_ESTATICO, guardadaYActualizada, paginaOffline, soloRed } from './estrategias';
import { apiRedPrimero, entrada, limpiar, paginaUsuario, pdfCachePrimero, pdfSwr } from './usuario';

/**
 * Service worker del portal (escrito a mano, ver docs/progreso-pwa.md). Lo compila esbuild a `/sw.js`
 * (`integraciones/service-worker.mjs`). Qué se guarda lo decide `estrategiaDe` (lista de permitidos): el panel,
 * el login y los POST nunca pasan por la caché.
 */
const sw = self as unknown as ServiceWorkerGlobalScope;

sw.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_ESTATICO)
      .then((cache) => cache.addAll(PRECACHE_SW.map((ruta) => new Request(ruta, { cache: 'no-cache' }))))
      .then(() => sw.skipWaiting()),
  );
});

sw.addEventListener('activate', (event) => {
  event.waitUntil(borrarEstaticosViejos().then(() => sw.clients.claim()));
});

function responder(estrategia: Estrategia, event: FetchEvent): Promise<Response> | null {
  switch (estrategia.tipo) {
    case 'estatico':
      return estrategia.conHash ? archivoConHash(event.request) : archivoSinHash(event);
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
