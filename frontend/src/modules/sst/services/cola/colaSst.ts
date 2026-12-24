import { API_SST } from '@volador/shared/reglas';
import { obtener } from '@core/api/cliente';
import { crearCola, type Cola, type NuevaPendiente } from '@core/pwa/cola/cola';
import { almacenIdb } from '@core/pwa/cola/almacenIdb';
import type { ResumenProceso } from '@core/pwa/cola/tipos';
import { isSesionTrabajador } from '@modules/sst/lib/capacitacion';
import { ejecutarSst, esDuplicadoSst, esPendienteSst, type DatosSst, type PendienteSst } from './datos';

/** Evento de la ventana cuando la cola cambia (`detail.resumen` tras una vuelta de envíos). */
export const EVENTO_COLA = 'volador:cola';
export interface DetalleEventoCola {
  readonly resumen?: ResumenProceso<DatosSst>;
}

let cola: Cola<DatosSst> | null = null;

/** La cola del recorrido (se crea al primer uso: nada de IndexedDB al renderizar en el servidor). */
export function colaSst(): Cola<DatosSst> {
  cola ??= crearCola({ almacen: almacenIdb(esPendienteSst), ejecutar: ejecutarSst, esDuplicado: esDuplicadoSst });
  return cola;
}

function avisar(detalle: DetalleEventoCola): void {
  window.dispatchEvent(new CustomEvent<DetalleEventoCola>(EVENTO_COLA, { detail: detalle }));
}

/** Guarda un envío hecho sin señal. `null` si no se pudo (sin IndexedDB o sin dueño conocido): el llamador avisa del error. */
export async function encolarSst(nueva: NuevaPendiente<DatosSst>): Promise<PendienteSst | null> {
  try {
    const pendiente = await colaSst().encolar(nueva);
    if (pendiente) avisar({});
    return pendiente;
  } catch {
    return null;
  }
}

/** El envío `ref` ya no necesita su copia rechazada: la persona la quitó, o lo envió bien con red. */
export async function olvidarRechazadoSst(ref: string): Promise<void> {
  const habia = await colaSst()
    .olvidarRechazado(ref)
    .catch(() => false);
  if (habia) avisar({});
}

/** Login correcto: la cola es de esta persona (lo de otra se borra sin enviarse). */
export async function iniciarSesionCola(trabajadorId: string): Promise<void> {
  await colaSst()
    .iniciarSesion(trabajadorId)
    .catch(() => {});
}

/** Sesión abierta antes de esta versión (sin dueño guardado): se toma de `/api/sst/me`, con red. */
export async function asegurarDueno(): Promise<void> {
  const dueno = await colaSst()
    .dueno()
    .catch(() => {});
  // Ya conocido, o sin IndexedDB (`undefined`): nada que hacer.
  if (dueno !== null) return;
  const me = await obtener(API_SST.me, isSesionTrabajador);
  if (me.ok) await iniciarSesionCola(me.data.trabajadorId);
}

/** Una sola vuelta a la vez entre pestañas (Web Locks); si otra pestaña está enviando, esta no hace nada. */
async function conCandado<T>(tarea: () => Promise<T>): Promise<T | null> {
  if (typeof navigator === 'undefined' || !('locks' in navigator)) return tarea();
  return navigator.locks.request('volador-cola', { ifAvailable: true }, (candado) => (candado ? tarea() : null));
}

/**
 * Envía lo pendiente con la sesión actual (`/api/sst/me` dice de quién es: lo de otra persona se descarta). `null`
 * si no había nada o si otra pestaña está en eso.
 */
export function procesarColaSst(opciones: { readonly forzar?: boolean } = {}): Promise<ResumenProceso<DatosSst> | null> {
  return conCandado(async () => {
    const instancia = colaSst();
    // Lo rechazado no sale solo: espera a la persona ("Enviar ahora" también lo reintenta).
    if (!(await instancia.pendientes()).some((p) => opciones.forzar || !p.rechazo)) return null;
    const me = await obtener(API_SST.me, isSesionTrabajador);
    if (!me.ok) {
      const resumen: ResumenProceso<DatosSst> = { desenlaces: [], detenido: me.status === 401 ? 'sin_sesion' : 'sin_red' };
      avisar({ resumen });
      return resumen;
    }
    const resumen = await instancia.procesar(me.data.trabajadorId, opciones);
    avisar({ resumen });
    return resumen;
  });
}
