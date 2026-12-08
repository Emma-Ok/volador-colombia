import { clear, createStore, del, get, set, values } from 'idb-keyval';
import type { AlmacenCola, DatosPendiente, Pendiente } from '@core/pwa/cola/tipos';

/**
 * La cola en IndexedDB (idb-keyval): sobrevive a cerrar la pestaña o la app. Los `File`/`Blob` de las subidas se
 * guardan tal cual (clon estructurado). Una base por almacén (idb-keyval no comparte bases entre almacenes).
 */
const NOMBRE = 'volador-cola';
const almacenes = () => ({ pendientes: createStore(NOMBRE, 'pendientes'), meta: createStore(`${NOMBRE}-meta`, 'meta') });

export function almacenIdb<D extends DatosPendiente>(esPendiente: (valor: unknown) => valor is Pendiente<D>): AlmacenCola<D> {
  const { pendientes, meta } = almacenes();
  return {
    todos: async () => (await values<unknown>(pendientes)).filter(esPendiente),
    guardar: (p) => set(p.id, p, pendientes),
    borrar: (id) => del(id, pendientes),
    vaciar: () => clear(pendientes),
    leerDueno: async () => {
      const dueno = await get<unknown>('dueno', meta);
      return typeof dueno === 'string' ? dueno : null;
    },
    guardarDueno: (dueno) => (dueno === null ? del('dueno', meta) : set('dueno', dueno, meta)),
  };
}

/** Cuántos envíos esperan red en este celular (para avisar antes de salir). Sin IndexedDB, 0. */
export async function contarPendientesLocales(): Promise<number> {
  if (typeof indexedDB === 'undefined') return 0;
  return (await values<unknown>(almacenes().pendientes)).length;
}

/** Cierre de sesión (desde el header, que no conoce los módulos): borra la cola y su dueño. */
export async function vaciarColaLocal(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const { pendientes, meta } = almacenes();
  await clear(pendientes);
  await del('dueno', meta);
}
