import { limpiarCacheUsuario } from '@core/pwa/cacheUsuario';
import { contarPendientesLocales, vaciarColaLocal } from '@core/pwa/cola/almacenIdb';

/** Con envíos sin conexión en espera pide confirmar la salida (`{n}`: cuántos). `false` si la persona se queda. */
export async function confirmarSalida(textoPendientes: string): Promise<boolean> {
  const pendientes = await contarPendientesLocales().catch(() => 0);
  return pendientes === 0 || window.confirm(textoPendientes.replace('{n}', () => String(pendientes)));
}

/** Lo guardado para usar sin conexión (copias y envíos en espera) es de quien sale: no queda en el celular. */
export async function olvidarPersona(): Promise<void> {
  await Promise.all([limpiarCacheUsuario(), vaciarColaLocal().catch(() => undefined)]);
}
