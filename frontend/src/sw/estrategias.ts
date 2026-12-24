import { RUTA_OFFLINE, yaNoCorresponde } from '../core/pwa/rutas';

/**
 * Estrategias de caché del service worker. Solo se guardan respuestas 200 del mismo origen que no vengan de una
 * redirección: nunca un 401, una página de login a la que redirigió la sesión vencida ni un error.
 */

export function esGuardable(res: Response): boolean {
  return res.status === 200 && res.type === 'basic' && !res.redirected;
}

/** Página "Sin conexión" (guardada al instalar). */
export async function paginaOffline(): Promise<Response> {
  const guardada = await caches.match(RUTA_OFFLINE);
  return guardada ?? new Response('Sin conexión', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
}

export interface OpcionesPrimeroCache {
  readonly puedeGuardar?: () => boolean;
  /** Lo que se va a guardar se confirma con el servidor, sin fiarse de la copia HTTP del navegador. */
  readonly revalidar?: boolean;
}

/** Primero la caché; si no está, la red (y se guarda si `puedeGuardar`). */
export async function primeroCache(request: Request, cacheNombre: string, opciones: OpcionesPrimeroCache = {}): Promise<Response> {
  const cache = await caches.open(cacheNombre);
  const guardada = await cache.match(request);
  if (guardada) return guardada;
  const res = await fetch(request, opciones.revalidar ? { cache: 'no-cache' } : {});
  if (esGuardable(res) && (opciones.puedeGuardar?.() ?? true)) await cache.put(request, res.clone());
  return res;
}

/** Página que no se guarda: la red y, si no hay, "Sin conexión". */
export async function soloRed(request: Request): Promise<Response> {
  try {
    return await fetch(request);
  } catch {
    return paginaOffline();
  }
}

export interface OpcionesSwr {
  /** Clave en la caché (por defecto, la petición). */
  readonly clave?: string;
  /**
   * Se consulta justo antes de guardar: `false` si mientras tanto se cerró la sesión (la respuesta en camino es de
   * la persona que salió y no debe quedar).
   */
  readonly puedeGuardar?: () => boolean;
  /** Si la página ya no es para esta sesión (`yaNoCorresponde`), se borra la copia guardada. */
  readonly olvidarSiNoCorresponde?: boolean;
}

/** Revalida contra la red y actualiza la copia; devuelve la respuesta de la red. */
async function revalidar(request: Request, cache: Cache, clave: RequestInfo, opciones: OpcionesSwr): Promise<Response> {
  const res = await fetch(request);
  const puede = opciones.puedeGuardar?.() ?? true;
  if (puede && esGuardable(res)) await cache.put(clave, res.clone());
  else if (opciones.olvidarSiNoCorresponde && yaNoCorresponde(res)) await cache.delete(clave);
  return res;
}

/**
 * Stale-while-revalidate: la copia guardada al instante y la red por detrás (la próxima visita ve lo nuevo). Sin
 * copia, la red; si tampoco hay red, la promesa falla (quien llama decide el respaldo).
 */
export async function guardadaYActualizada(event: FetchEvent, cacheNombre: string, opciones: OpcionesSwr = {}): Promise<Response> {
  const cache = await caches.open(cacheNombre);
  const clave = opciones.clave ?? event.request;
  const guardada = await cache.match(clave);
  const red = revalidar(event.request, cache, clave, opciones);
  if (!guardada) return red;
  event.waitUntil(red.then(() => {}).catch(() => {}));
  return guardada;
}
