import { useCallback, useEffect, useReducer, useRef } from 'react';
import { toast } from 'sonner';
import { mensajeDeError } from '@core/api/mensajes';
import type { Desenlace, ResumenProceso } from '@core/pwa/cola/tipos';
import { sinConexionContent as textos } from '@modules/sst/data/sinConexion.data';
import { formatTemplate } from '@modules/sst/services/progress';
import type { DatosSst, PendienteSst } from './datos';
import { asegurarDueno, colaSst, EVENTO_COLA, olvidarRechazadoSst, procesarColaSst, type DetalleEventoCola } from './colaSst';

/** Con red y algo pendiente, se reintenta cada tanto (cada pendiente respeta su propia espera). */
export const INTERVALO_COLA_MS = 20_000;

export interface EstadoCola {
  readonly pendientes: readonly PendienteSst[];
  readonly enLinea: boolean;
  readonly sinSesion: boolean;
  readonly enviando: boolean;
}

export type AccionCola =
  | { readonly tipo: 'leidas'; readonly pendientes: readonly PendienteSst[] }
  | { readonly tipo: 'conexion'; readonly enLinea: boolean }
  | { readonly tipo: 'enviando' }
  | { readonly tipo: 'procesado'; readonly resumen: ResumenProceso<DatosSst> | null };

export const COLA_INICIAL: EstadoCola = { pendientes: [], enLinea: true, sinSesion: false, enviando: false };

export function reducirCola(estado: EstadoCola, accion: AccionCola): EstadoCola {
  switch (accion.tipo) {
    case 'leidas':
      return { ...estado, pendientes: accion.pendientes };
    case 'conexion':
      return { ...estado, enLinea: accion.enLinea };
    case 'enviando':
      return { ...estado, enviando: true };
    case 'procesado':
      return { ...estado, enviando: false, sinSesion: accion.resumen?.detenido === 'sin_sesion' };
  }
}

/** Avisa cada desenlace; `true` si algo llegó al servidor (el programa cambió). */
function avisarDesenlaces(desenlaces: readonly Desenlace<DatosSst>[]): boolean {
  let llego = false;
  for (const d of desenlaces) {
    const etiqueta = { etiqueta: d.pendiente.etiqueta };
    if (d.tipo === 'enviado' || d.tipo === 'ya_enviado') {
      llego = true;
      toast.success(formatTemplate(textos.enviado, etiqueta), { id: `cola-${d.pendiente.id}` });
    } else if (d.tipo === 'rechazado') {
      toast.error(formatTemplate(textos.rechazado, etiqueta), { description: mensajeDeError(d.error), id: `cola-${d.pendiente.id}` });
    }
  }
  return llego;
}

/** Escucha la red y la cola: al volver la señal (o cada `INTERVALO_COLA_MS`) envía lo pendiente. */
function useEnviosAutomaticos(dispatch: (a: AccionCola) => void, procesar: () => Promise<void>, alEntregar: () => void) {
  const leer = useCallback(async () => {
    const pendientes = await colaSst()
      .pendientes()
      .catch(() => []);
    dispatch({ tipo: 'leidas', pendientes });
  }, [dispatch]);

  useEffect(() => {
    dispatch({ tipo: 'conexion', enLinea: navigator.onLine });
    void leer();
    if (navigator.onLine) void asegurarDueno().then(procesar);
    const alConectar = () => {
      dispatch({ tipo: 'conexion', enLinea: true });
      void procesar();
    };
    const alDesconectar = () => dispatch({ tipo: 'conexion', enLinea: false });
    const alCambiarCola = (evento: Event) => {
      const { resumen } = (evento as CustomEvent<DetalleEventoCola>).detail;
      if (resumen && avisarDesenlaces(resumen.desenlaces)) alEntregar();
      void leer();
    };
    window.addEventListener('online', alConectar);
    window.addEventListener('offline', alDesconectar);
    window.addEventListener(EVENTO_COLA, alCambiarCola);
    return () => {
      window.removeEventListener('online', alConectar);
      window.removeEventListener('offline', alDesconectar);
      window.removeEventListener(EVENTO_COLA, alCambiarCola);
    };
  }, [dispatch, leer, procesar, alEntregar]);
}

/**
 * Cola de envíos sin conexión de la página (uno por página, en el shell del recorrido): cuántos esperan, si hay
 * red, si la sesión venció y "Enviar ahora". `alEntregar`: algo llegó al servidor (se refresca el programa).
 */
export function useColaPendiente(alEntregar: () => void) {
  const [estado, dispatch] = useReducer(reducirCola, COLA_INICIAL);
  const alEntregarRef = useRef(alEntregar);
  alEntregarRef.current = alEntregar;
  const entregar = useCallback(() => alEntregarRef.current(), []);

  const procesar = useCallback(async (forzar = false) => {
    if (!navigator.onLine) return;
    dispatch({ tipo: 'enviando' });
    const resumen = await procesarColaSst({ forzar }).catch(() => null);
    dispatch({ tipo: 'procesado', resumen });
  }, []);
  const procesarAutomatico = useCallback(() => procesar(false), [procesar]);

  useEnviosAutomaticos(dispatch, procesarAutomatico, entregar);

  const rechazados = estado.pendientes.filter((p) => p.rechazo);
  const total = estado.pendientes.length - rechazados.length;
  const hayPendientes = total > 0;
  useEffect(() => {
    if (!estado.enLinea || !hayPendientes) return;
    const reloj = window.setInterval(() => void procesarAutomatico(), INTERVALO_COLA_MS);
    return () => window.clearInterval(reloj);
  }, [estado.enLinea, hayPendientes, procesarAutomatico]);

  return {
    /** Los que esperan salir solos. */
    total,
    /** Los que el servidor rechazó: se conservan hasta que la persona decida. */
    rechazados,
    enLinea: estado.enLinea,
    sinSesion: estado.sinSesion,
    enviando: estado.enviando,
    enviarAhora: (): void => void procesar(true),
    quitar: (ref: string): void => void olvidarRechazadoSst(ref),
  };
}
