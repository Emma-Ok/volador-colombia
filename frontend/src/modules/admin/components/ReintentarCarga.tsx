import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { EstadoCarga } from '@core/ui/molecules/EstadoCarga';

export interface ReintentarCargaProps {
  readonly mensaje: string;
}

/**
 * Error de carga de una página del panel (SSR) con "Reintentar": la página se pide de nuevo al servidor, que es
 * quien trae los datos. Isla mínima porque `AdminNotice` es Astro y no puede pasar una función.
 */
function ReintentarCargaIsla({ mensaje }: ReintentarCargaProps) {
  return <EstadoCarga estado="error" mensajeError={mensaje} onReintentar={() => window.location.reload()} />;
}

export const ReintentarCarga = conLimiteDeError(ReintentarCargaIsla, 'ReintentarCarga');
