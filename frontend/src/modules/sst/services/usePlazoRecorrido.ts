import { useEffect, useState } from 'react';
import type { PlazoPersona } from '@volador/shared';
import type { ApiRecorrido } from '@volador/shared/reglas';
import { obtener } from '@core/api/cliente';
import { esPlazoPersona, hoyBogota, plazoAvisable, recordarHoy, yaRecordadoHoy, type PlazoAvisable } from '@modules/sst/lib/plazo';

const almacen = () => (typeof window === 'undefined' ? null : window.localStorage);

/**
 * Plazo de la persona de la sesión. Sin red o con error no muestra nada (el banner es un aviso, nunca bloquea).
 * El recordatorio en ventana sale la primera vez que entra cada día.
 */
export function usePlazoRecorrido(api: ApiRecorrido) {
  const [plazo, setPlazo] = useState<PlazoAvisable | null>(null);
  const [recordatorio, setRecordatorio] = useState(false);

  useEffect(() => {
    let vigente = true;
    void obtener(api.plazo, esPlazoPersona).then((r) => {
      if (!vigente || !r.ok) return;
      const avisable = plazoAvisable(r.data satisfies PlazoPersona);
      setPlazo(avisable);
      const hoy = hoyBogota();
      if (avisable && !yaRecordadoHoy(almacen(), hoy)) {
        recordarHoy(almacen(), hoy);
        setRecordatorio(true);
      }
    });
    return () => {
      vigente = false;
    };
  }, [api]);

  return { plazo, recordatorio, cerrarRecordatorio: () => setRecordatorio(false) };
}
