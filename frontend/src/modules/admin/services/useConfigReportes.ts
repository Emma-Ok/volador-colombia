import { useState } from 'react';
import type { ConfiguracionReportes } from '@volador/shared';
import { urlCanalValida, type CanalReporte } from '@volador/shared/reportes-reglas';
import type { ApiResult } from '@core/api/cliente';
import { mensajeDeError } from '@core/api/mensajes';
import { adminContent } from '@modules/admin/data/admin.data';
import type { AdminReportesTexts } from '@modules/admin/data/admin.reportes.data';
import { ingresarAdminHref } from '@modules/admin/lib/admin';

export interface AvisoConfig {
  readonly tipo: 'ok' | 'error';
  readonly texto: string;
}

/**
 * Configuración de los reportes: cada cambio se guarda por separado y la respuesta trae la configuración completa ya
 * recalculada. `aplicar` devuelve el aviso para mostrarlo junto a lo que se cambió.
 */
export function useConfigReportes(inicial: ConfiguracionReportes, texts: AdminReportesTexts['config']) {
  const [config, setConfig] = useState(inicial);
  const [ocupado, setOcupado] = useState(false);

  const aplicar = async (pedido: Promise<ApiResult<ConfiguracionReportes>>): Promise<AvisoConfig> => {
    setOcupado(true);
    const result = await pedido;
    setOcupado(false);
    if (result.ok) {
      setConfig(result.data);
      return { tipo: 'ok', texto: texts.guardado };
    }
    if (result.status === 401) window.location.assign(ingresarAdminHref(window.location.pathname));
    return { tipo: 'error', texto: mensajeDeError(result, { respaldo: adminContent.errores.network }) };
  };

  return { config, ocupado, aplicar };
}
export type ControlConfig = ReturnType<typeof useConfigReportes>;

/** Problema del canal antes de guardar (el servidor aplica lo mismo); `null` si está bien. */
export function problemaCanal(canal: CanalReporte, url: string, texts: AdminReportesTexts['config']['canal']): string | null {
  const direccion = url.trim();
  if (!direccion) return canal === 'externo' ? texts.urlFalta : null;
  return urlCanalValida(direccion) ? null : texts.urlInvalida;
}

/** La lista con el elemento `indice` movido una posición (`-1` sube, `1` baja). */
export function mover<T>(lista: readonly T[], indice: number, paso: -1 | 1): T[] {
  const copia = [...lista];
  const [elemento] = copia.splice(indice, 1);
  if (elemento !== undefined) copia.splice(indice + paso, 0, elemento);
  return copia;
}
