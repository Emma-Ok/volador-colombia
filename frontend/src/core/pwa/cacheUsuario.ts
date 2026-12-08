import { CACHE_USUARIO, clavePagina, MENSAJE_LIMPIAR } from '@core/pwa/rutas';

/**
 * Lo que guardó el service worker de la persona con sesión (páginas del recorrido, datos y PDFs). Se borra al salir
 * y al entrar (si el celular lo comparten, nadie ve lo de otro). El aviso al service worker anula además lo que
 * estuviera en camino de guardarse. Sin service worker ni Cache API no hace nada.
 */
export async function limpiarCacheUsuario(): Promise<void> {
  if (typeof navigator !== 'undefined') navigator.serviceWorker?.controller?.postMessage({ tipo: MENSAJE_LIMPIAR });
  if (typeof caches === 'undefined') return;
  await caches.delete(CACHE_USUARIO).catch(() => false);
}

/** Olvida la copia guardada de una página (estaba vieja): la próxima carga va a la red. */
export async function olvidarPaginaGuardada(href: string): Promise<void> {
  if (typeof caches === 'undefined') return;
  const cache = await caches.open(CACHE_USUARIO);
  await cache.delete(clavePagina(new URL(href, window.location.origin)));
}
