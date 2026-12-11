import { useEffect, useState } from 'react';
import type { AvisoTrabajador, BandejaAvisos } from '@volador/shared';
import type { ApiRecorrido } from '@volador/shared/reglas';
import type { ApiResult } from '@core/api/cliente';
import { avisosApi } from '@modules/sst/services/avisosApi';

/** Bandeja de avisos: marcar uno, todos, o abrir (marca y navega; sin red navega igual). */
export function useBandejaAvisos(inicial: BandejaAvisos, api: ApiRecorrido) {
  const [bandeja, setBandeja] = useState(inicial);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState(false);

  const aplicar = async (pedido: Promise<ApiResult<BandejaAvisos>>) => {
    setOcupado(true);
    const r = await pedido;
    setOcupado(false);
    if (r.ok) setBandeja(r.data);
    else if (r.status === 401) return window.location.reload();
    setError(!r.ok);
  };

  const marcar = (aviso: AvisoTrabajador) => aplicar(avisosApi.leer(api, aviso.id));
  const leerTodos = () => aplicar(avisosApi.leerTodos(api));
  const abrir = async (aviso: AvisoTrabajador) => {
    if (!aviso.enlace) return;
    if (aviso.leidoEn === null) await avisosApi.leer(api, aviso.id);
    window.location.assign(aviso.enlace);
  };

  return { ...bandeja, ocupado, error, marcar, leerTodos, abrir };
}

/** Avisos de la persona dentro del recorrido; `null` mientras cargan o si no se pudo (no estorba la actividad). */
export function useAvisosEnRecorrido(api: ApiRecorrido): BandejaAvisos | null {
  const [bandeja, setBandeja] = useState<BandejaAvisos | null>(null);
  useEffect(() => {
    let vigente = true;
    void avisosApi.bandeja(api).then((r) => {
      if (vigente && r.ok) setBandeja(r.data);
    });
    return () => {
      vigente = false;
    };
  }, [api]);
  return bandeja;
}
