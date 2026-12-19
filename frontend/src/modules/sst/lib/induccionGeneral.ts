import type { InduccionResumen } from '@volador/shared';
import type { StatusDotState } from '@core/ui/atoms/StatusDot';
import { induccionGeneralTexts as t } from '@modules/sst/data/induccionGeneral.data';
import { formatTemplate } from '@modules/sst/services/progress';

/** Línea de estado bajo «Inducción general»: Pendiente, «Video 40 %», Evaluación, Identificación de peligros o «Certificado IND-0001». */
export function textoEstadoInduccion(r: InduccionResumen): string {
  if (r.paso === 'video') return formatTemplate(t.estados.video, { porcentaje: r.porcentajeVideo ?? 0 });
  if (r.paso === 'completada') return formatTemplate(t.estados.completada, { codigo: r.certificadoCodigo ?? '' });
  return t.estados[r.paso];
}

/** Punto de estado de la fila: hecha con check, en curso o pendiente. */
export function puntoInduccion(r: InduccionResumen): StatusDotState {
  if (r.paso === 'completada') return 'done';
  return r.paso === 'pendiente' ? 'pending' : 'progress';
}

export function estadoAriaInduccion(r: InduccionResumen): string {
  if (r.paso === 'completada') return t.estadoAria.completada;
  return r.paso === 'pendiente' ? t.estadoAria.pendiente : t.estadoAria.en_progreso;
}
