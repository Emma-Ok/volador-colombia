/** Datos propios de los soportes de ARL y de aptitud médica (0036): validación, vigencia y quién los ve. */
import {
  conceptoRestringe,
  esRequisitoSensible,
  metadatosSoporteHasta,
  type ConceptoMedico,
  type MetadatosSoporte,
  type RequisitoContratista,
} from '@volador/shared';
import { ErrorValidacion, errores } from './errores.ts';
import { err, ok, type Result } from './resultado.ts';
import type { ArchivoContratista, MetadatosArchivo } from '../puertos/contratistas.ts';

const FALTAN: Readonly<Record<MetadatosSoporte['requisito'], string>> = {
  arl_afiliacion: 'Indica la clase de riesgo (I a V) y la fecha de expedición del certificado (no puede ser futura).',
  aptitud_medica:
    'Indica la fecha del examen (no puede ser futura), el tipo y el concepto, y autoriza el tratamiento de este dato de salud.',
};

const llevaMetadatos = (requisito: RequisitoContratista): requisito is MetadatosSoporte['requisito'] => requisito in FALTAN;

/** Datos del soporte según el requisito; `null` si no lleva. La fecha de la autorización la pone el servidor. */
export function validarMetadatos(
  requisito: RequisitoContratista,
  enviados: unknown,
  momento: { readonly hoy: string; readonly iso: string },
): Result<MetadatosArchivo | null, ErrorValidacion> {
  if (!llevaMetadatos(requisito)) {
    return enviados === null ? ok(null) : err(errores.datosDocumentoInvalidos('Este documento no lleva datos adicionales.'));
  }
  const campos = typeof enviados === 'object' && enviados !== null ? enviados : {};
  const r = metadatosSoporteHasta(momento.hoy).safeParse({ ...campos, requisito });
  if (!r.success) return err(errores.datosDocumentoInvalidos(FALTAN[requisito]));
  if (r.data.requisito === 'arl_afiliacion') return ok(r.data);
  return ok({ ...r.data, autorizacion: { version: r.data.autorizacion.version, fecha: momento.iso } });
}

/** Desde cuándo cuenta la vigencia: la expedición del certificado de ARL o el examen médico. */
export function inicioVigencia(m: MetadatosArchivo): string {
  return m.requisito === 'arl_afiliacion' ? m.fechaExpedicion : m.fechaExamen;
}

/** Carpeta del bucket: los datos de salud, aparte de los demás soportes. */
export function carpetaSoporte(requisito: RequisitoContratista, empresaId: string, trabajadorId: string): string {
  const base = `${empresaId}/${trabajadorId}`;
  return esRequisitoSensible(requisito) ? `sensibles/${base}` : base;
}

/** El concepto no permite aprobar (aplazado o no apto). */
export function tieneRestriccion(m: MetadatosArchivo | null): boolean {
  return m?.requisito === 'aptitud_medica' && conceptoRestringe(m.concepto);
}

/** Clase de riesgo del certificado de ARL más reciente (`archivos`, del más nuevo al más antiguo). */
export function claseRiesgoDe(archivos: readonly Pick<ArchivoContratista, 'metadatos'>[]): number | null {
  for (const { metadatos } of archivos) if (metadatos?.requisito === 'arl_afiliacion') return metadatos.claseRiesgo;
  return null;
}

export function aConceptoMedico(m: MetadatosArchivo | null): ConceptoMedico | null {
  if (m?.requisito !== 'aptitud_medica') return null;
  return { fechaExamen: m.fechaExamen, tipoExamen: m.tipoExamen, concepto: m.concepto, autorizacion: m.autorizacion };
}
