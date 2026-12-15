import type { MetadatosSoporte } from '@volador/shared';
import { AUTORIZACION_SALUD, type ConceptoAptitudId, type RequisitoContratista, type TipoExamen } from '@volador/shared/reglas';
import type { DocumentosTexts } from '@modules/sst/domain/types';

/** Lo que la persona llena junto al archivo (ARL y aptitud médica); la fecha va aparte, como en los demás soportes. */
export interface DatosSoporte {
  /** 1 a 5; `null` sin elegir. */
  readonly claseRiesgo: number | null;
  readonly tipoExamen: TipoExamen | null;
  readonly concepto: ConceptoAptitudId | null;
  readonly autoriza: boolean;
}

export const DATOS_SOPORTE_VACIOS: DatosSoporte = { claseRiesgo: null, tipoExamen: null, concepto: null, autoriza: false };

/** Requisitos cuyo soporte lleva datos propios. */
export function llevaDatos(requisito: RequisitoContratista): requisito is MetadatosSoporte['requisito'] {
  return requisito === 'arl_afiliacion' || requisito === 'aptitud_medica';
}

export type ResultadoDatos =
  { readonly ok: true; readonly metadatos: MetadatosSoporte | null } | { readonly ok: false; readonly error: string };

/** Datos listos para enviar, o qué falta. El servidor valida igual y decide (`metadatosSoporteHasta`). */
export function armarMetadatos(
  requisito: RequisitoContratista,
  fecha: string,
  datos: DatosSoporte,
  { hoy, texts }: { readonly hoy: string; readonly texts: DocumentosTexts['datos'] },
): ResultadoDatos {
  if (!llevaDatos(requisito)) return { ok: true, metadatos: null };
  if (fecha > hoy) return { ok: false, error: texts.fechaFutura };
  if (requisito === 'arl_afiliacion') {
    if (datos.claseRiesgo === null) return { ok: false, error: texts.faltaClase };
    return { ok: true, metadatos: { requisito, claseRiesgo: datos.claseRiesgo, fechaExpedicion: fecha } };
  }
  if (!datos.tipoExamen) return { ok: false, error: texts.faltaTipo };
  if (!datos.concepto) return { ok: false, error: texts.faltaConcepto };
  if (!datos.autoriza) return { ok: false, error: texts.faltaAutorizacion };
  return {
    ok: true,
    metadatos: {
      requisito,
      fechaExamen: fecha,
      tipoExamen: datos.tipoExamen,
      concepto: datos.concepto,
      autorizacion: { version: AUTORIZACION_SALUD.version },
    },
  };
}
