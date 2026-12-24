import { PREFIJO_CACHE_ESTATICO, RUTA_OFFLINE, yaNoCorresponde } from '../core/pwa/rutas';

/**
 * Estrategias de caché del service worker. Solo se guardan respuestas 200 del mismo origen que no vengan de una
 * redirección: nunca un 401, una página de login a la que redirigió la sesión vencida ni un error.
 */

/** Caché de archivos públicos de esta versión del service worker. */
export const CACHE_ESTATICO = `${PREFIJO_CACHE_ESTATICO}${VERSION_SW}`;

export function esGuardable(res: Response): boolean {
  return res.status === 200 && res.type === 'basic' && !res.redirected;
}

/** Página "Sin conexión" de esta versión (guardada al instalar; la del despliegue anterior puede seguir en su caché). */
export async function paginaOffline(): Promise<Response> {
  const guardada = await caches.match(RUTA_OFFLINE, { cacheName: CACHE_ESTATICO });
  return guardada ?? new Response('Sin conexión', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
}

/** Primero la caché; si no está, la red (y se guarda si `puedeGuardar`). */
export async function primeroCache(request: Request, cacheNombre: string, puedeGuardar: () => boolean): Promise<Response> {
  const cache = await caches.open(cacheNombre);
  const guardada = await cache.match(request);
  if (guardada) return guardada;
  const res = await fetch(request);
  if (esGuardable(res) && puedeGuardar()) await cache.put(request, res.clone());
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

export interface OpcionesCopia {
  /** Clave en la caché (por defecto, la petición). */
  readonly clave?: string;
  /**
   * Se consulta justo antes de guardar: `false` si mientras tanto se cerró la sesión (la respuesta en camino es de
   * la persona que salió y no debe quedar).
   */
  readonly puedeGuardar?: () => boolean;
  /** Si la página ya no es para esta sesión (`yaNoCorresponde`), se borra la copia guardada. */
  readonly olvidarSiNoCorresponde?: boolean;
  /** Se confirma con el servidor, sin fiarse de la copia HTTP del navegador (archivos sin hash en el nombre). */
  readonly confirmar?: boolean;
}

/** Deja la copia al día con lo que respondió la red (o la borra si ya no corresponde). */
async function actualizarCopia(res: Response, cache: Cache, clave: RequestInfo, opciones: OpcionesCopia): Promise<void> {
  const puede = opciones.puedeGuardar?.() ?? true;
  if (puede && esGuardable(res)) await cache.put(clave, res.clone());
  else if (opciones.olvidarSiNoCorresponde && yaNoCorresponde(res)) await cache.delete(clave);
}

/**
 * Stale-while-revalidate: la copia guardada al instante y la red por detrás (la próxima visita ve lo nuevo). Sin
 * copia, la red; si tampoco hay red, la promesa falla (quien llama decide el respaldo).
 */
export async function guardadaYActualizada(event: FetchEvent, cacheNombre: string, opciones: OpcionesCopia = {}): Promise<Response> {
  const cache = await caches.open(cacheNombre);
  const clave = opciones.clave ?? event.request;
  const guardada = await cache.match(clave);
  const pedirYGuardar = async () => {
    const res = await fetch(event.request, opciones.confirmar ? { cache: 'no-cache' } : {});
    await actualizarCopia(res, cache, clave, opciones);
    return res;
  };
  if (!guardada) return pedirYGuardar();
  event.waitUntil(pedirYGuardar().catch(() => {}));
  return guardada;
}

/** Con copia guardada, cuánto se espera a la red antes de mostrarla. */
export const ESPERA_RED_MS = 3_000;

/** La respuesta de la red si llega a tiempo; `null` si tarda más de `ESPERA_RED_MS` o falla. */
async function aTiempo(red: Promise<Response>): Promise<Response | null> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<null>((resolve) => {
    reloj = setTimeout(() => resolve(null), ESPERA_RED_MS);
  });
  try {
    return await Promise.race([red, limite]);
  } catch {
    return null;
  } finally {
    clearTimeout(reloj);
  }
}

/**
 * Primero la red; la copia guardada solo si no hay red, tarda o el servidor falla (5xx). Sin copia se espera a la red
 * lo que haga falta; si falla, la promesa falla.
 *
 * Lo que llega tarde no se guarda: la persona ve la copia, así que el navegador no pide los archivos de la página
 * nueva, y sin red esa página nueva no funcionaría. Solo se usa para olvidar la copia si ya no corresponde.
 */
export async function redConRespaldo(event: FetchEvent, cacheNombre: string, opciones: OpcionesCopia = {}): Promise<Response> {
  const cache = await caches.open(cacheNombre);
  const clave = opciones.clave ?? event.request;
  const guardada = await cache.match(clave);
  const red = fetch(event.request);
  const res = guardada ? await aTiempo(red) : await red;
  if (res && (!guardada || res.status < 500)) {
    event.waitUntil(actualizarCopia(res, cache, clave, opciones));
    return res;
  }
  const soloOlvidar = { ...opciones, puedeGuardar: () => false };
  event.waitUntil(red.then((tardia) => actualizarCopia(tardia, cache, clave, soloOlvidar)).catch(() => {}));
  return guardada ?? red;
}
