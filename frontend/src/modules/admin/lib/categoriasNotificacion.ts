import { categoriaDe, type CategoriaNotificacionValor } from '@volador/shared/notificaciones/categorias-reglas';
import { cn } from '@core/lib/cn';

/**
 * Color de cada categoría de notificación (DESIGN.md, "Categorías de notificaciones"): fondo suave y borde izquierdo
 * fuerte; la no leída, un tinte más intenso. El texto sigue en `ink` y la etiqueta lleva el color (AA medido); el
 * color nunca va solo: la categoría siempre está escrita.
 */
interface EstiloCategoria {
  readonly fondo: string;
  readonly fondoNoLeida: string;
  readonly borde: string;
  readonly etiqueta: string;
}

const ESTILOS: Readonly<Record<CategoriaNotificacionValor, EstiloCategoria>> = {
  reportes: { fondo: 'bg-warning-soft', fondoNoLeida: 'bg-warning-tint', borde: 'border-l-warning-graphic', etiqueta: 'text-warning' },
  capacitacion: { fondo: 'bg-info-soft', fondoNoLeida: 'bg-info-tint', borde: 'border-l-info-graphic', etiqueta: 'text-info' },
  certificados: { fondo: 'bg-success-soft', fondoNoLeida: 'bg-success-tint', borde: 'border-l-success-graphic', etiqueta: 'text-success' },
  contratistas: {
    fondo: 'bg-contractor-soft',
    fondoNoLeida: 'bg-contractor-tint',
    borde: 'border-l-contractor-graphic',
    etiqueta: 'text-contractor',
  },
  otras: { fondo: 'bg-surface-subtle', fondoNoLeida: 'bg-locked-soft', borde: 'border-l-locked', etiqueta: 'text-ink-secondary' },
};

export const estiloCategoria = (evento: string): EstiloCategoria => ESTILOS[categoriaDe(evento)];

/** Clases de la fila (o del encabezado) de una notificación según su categoría y si ya se leyó. */
export function claseNotificacion(evento: string, leida: boolean): string {
  const e = estiloCategoria(evento);
  return cn('border-l-4', e.borde, leida ? e.fondo : e.fondoNoLeida);
}
