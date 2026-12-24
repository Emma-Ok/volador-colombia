import { PREFIJO_CACHE_ESTATICO } from '../core/pwa/rutas';
import { CACHE_ESTATICO, esGuardable, guardadaYActualizada } from './estrategias';

/**
 * Al activar una versión nueva se borran las cachés de archivos viejas **menos la anterior**: las páginas guardadas
 * de la persona (`CACHE_USUARIO`) todavía piden los `/_astro/*` de ese despliegue, que ya no están en el servidor.
 * `caches.keys()` va en orden de creación: la última que no es la actual es la anterior.
 */
export async function borrarEstaticosViejos(): Promise<void> {
  const otras = (await caches.keys()).filter((n) => n.startsWith(PREFIJO_CACHE_ESTATICO) && n !== CACHE_ESTATICO);
  await Promise.all(otras.slice(0, -1).map((n) => caches.delete(n)));
}

/**
 * Archivo con hash en el nombre (nunca cambia): la copia de cualquier despliegue sirve. Si estaba en la caché del
 * anterior, pasa a la actual: lo que todavía se usa sobrevive al próximo despliegue.
 */
export async function archivoConHash(request: Request): Promise<Response> {
  const cache = await caches.open(CACHE_ESTATICO);
  const actual = await cache.match(request);
  if (actual) return actual;
  const res = (await caches.match(request)) ?? (await fetch(request));
  if (esGuardable(res)) await cache.put(request, res.clone());
  return res;
}

/**
 * Archivo público sin hash (`/docs`, `/images`, `/icons`): la copia al instante y se confirma con el servidor por
 * detrás, así un formato corregido llega aunque el service worker no haya cambiado.
 */
export function archivoSinHash(event: FetchEvent): Promise<Response> {
  return guardadaYActualizada(event, CACHE_ESTATICO, { confirmar: true });
}
