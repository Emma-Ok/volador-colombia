import { useEffect, useRef, useState } from 'react';
import type { Desenlace } from '@core/pwa/cola/tipos';
import type { DatosSst } from './datos';
import { colaSst, EVENTO_COLA, type DetalleEventoCola } from './colaSst';

/**
 * ¿El envío `ref` de este panel espera la red? Se lee al montar (sobrevive a recargar la página) y cada vez que la
 * cola cambia; lo que el servidor rechazó ya no espera (se puede volver a enviar). `alEntregarse` recibe su desenlace
 * cuando se envía (o el servidor lo rechaza). `ref` nulo: nada.
 */
export function usePendienteDe(ref: string | null, alEntregarse?: (desenlace: Desenlace<DatosSst>) => void): boolean {
  const [enCola, setEnCola] = useState(false);
  const callback = useRef(alEntregarse);
  callback.current = alEntregarse;

  useEffect(() => {
    if (!ref) return;
    let vigente = true;
    const revisar = () => {
      colaSst()
        .pendientes()
        .then((ps) => vigente && setEnCola(ps.some((p) => p.ref === ref && !p.rechazo)))
        .catch(() => {});
    };
    const alCambiarCola = (evento: Event) => {
      const { resumen } = (evento as CustomEvent<DetalleEventoCola>).detail;
      for (const d of resumen?.desenlaces ?? []) if (d.pendiente.ref === ref) callback.current?.(d);
      revisar();
    };
    revisar();
    window.addEventListener(EVENTO_COLA, alCambiarCola);
    return () => {
      vigente = false;
      window.removeEventListener(EVENTO_COLA, alCambiarCola);
    };
  }, [ref]);

  return enCola;
}
