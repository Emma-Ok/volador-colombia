import { useEffect, useState } from 'react';
import { destinoReporte, type DestinoReporte } from '@modules/sst/lib/reportes';
import { canalReportes } from '@modules/sst/services/reportesApi';

/**
 * Destino de "Reportar ahora" según el canal configurado en el panel. La página es estática: arranca con el
 * formulario del portal (que redirige solo si el canal es externo) y se afina cuando responde la API.
 */
export function useCanalReportes(): DestinoReporte {
  const [destino, setDestino] = useState<DestinoReporte>(() => destinoReporte(null));
  useEffect(() => {
    let vigente = true;
    void canalReportes().then((r) => {
      if (vigente && r.ok) setDestino(destinoReporte(r.data));
    });
    return () => {
      vigente = false;
    };
  }, []);
  return destino;
}
