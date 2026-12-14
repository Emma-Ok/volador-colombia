import type { EstadoCarga } from '@volador/shared/ui/estado-carga';

export interface DatosDeCarga {
  readonly cargando: boolean;
  /** Mensaje del error (o `null`/`undefined` si no hubo). */
  readonly error?: string | null | undefined;
  /** No llegó nada que mostrar. */
  readonly vacio?: boolean;
}

/**
 * De lo que ya guardan los hooks (`cargando`, `error`) al estado común de `EstadoCarga`. El error manda sobre la
 * carga solo si no se está reintentando: así "Reintentar" vuelve a mostrar el esqueleto.
 */
export function estadoCargaDe({ cargando, error, vacio = false }: DatosDeCarga): EstadoCarga {
  if (cargando) return 'cargando';
  if (error) return 'error';
  return vacio ? 'vacio' : 'listo';
}
