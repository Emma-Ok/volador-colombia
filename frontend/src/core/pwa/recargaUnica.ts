/**
 * Recarga de una página vieja (copia del service worker) **una sola vez**: la marca vive en `sessionStorage` por
 * ruta. Si tras recargar el estado sigue "distinto", no se vuelve a recargar (sin bucles); cuando la página llega
 * al día, la marca se quita para la próxima vez. Sin `sessionStorage` (modo privado estricto) nunca se recarga.
 */
export type AlmacenRecarga = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const PREFIJO = 'volador:recarga-copia:';

/** `true` (y deja la marca) si esta ruta aún no se recargó; `false` si ya se recargó una vez o no hay almacén. */
export function reservarRecarga(ruta: string, almacen: AlmacenRecarga | null): boolean {
  if (!almacen || almacen.getItem(PREFIJO + ruta) !== null) return false;
  almacen.setItem(PREFIJO + ruta, '1');
  return true;
}

/** La página quedó al día: la próxima copia vieja de esta ruta puede recargarse otra vez. */
export function liberarRecarga(ruta: string, almacen: AlmacenRecarga | null): void {
  almacen?.removeItem(PREFIJO + ruta);
}

/** `sessionStorage` del navegador, o `null` si no está o lo bloquea el navegador. */
export function almacenDeSesion(): AlmacenRecarga | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    // Safari con cookies bloqueadas lanza al tocarlo: sin almacén, sin recarga.
    return null;
  }
}
