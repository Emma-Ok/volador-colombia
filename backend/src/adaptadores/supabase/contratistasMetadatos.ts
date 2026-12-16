import { ClaseRiesgoARL, ConceptoAptitud, TIPOS_EXAMEN, type RequisitoContratista } from '@volador/shared';
import { z } from 'zod';
import { errores } from '../../dominio/errores.ts';
import { log } from '../../lib/log.ts';
import type { MetadatosArchivo } from '../../puertos/contratistas.ts';
import type { Json } from './database.types.ts';

/** `contratista_archivos.metadatos` (0036): vacío salvo en el certificado de ARL y el concepto de aptitud médica. */
export const MetadatosRowSchema = z.object({
  clase_riesgo: ClaseRiesgoARL.optional(),
  fecha_expedicion: z.string().optional(),
  fecha_examen: z.string().optional(),
  tipo_examen: z.enum(TIPOS_EXAMEN).optional(),
  concepto: ConceptoAptitud.optional(),
  autorizacion: z.object({ version: z.string(), fecha: z.string() }).optional(),
});
type MetadatosRow = z.infer<typeof MetadatosRowSchema>;

function incompletos(requisito: string): never {
  log.error('db_forma_inesperada', { origen: 'contratistas.metadatos', requisito });
  throw errores.baseDeDatos();
}

export function toMetadatos(requisito: RequisitoContratista, m: MetadatosRow): MetadatosArchivo | null {
  if (requisito === 'arl_afiliacion') {
    if (m.clase_riesgo === undefined || !m.fecha_expedicion) return incompletos(requisito);
    return { requisito, claseRiesgo: m.clase_riesgo, fechaExpedicion: m.fecha_expedicion };
  }
  if (requisito !== 'aptitud_medica') return null;
  if (!m.fecha_examen || !m.tipo_examen || !m.concepto || !m.autorizacion) return incompletos(requisito);
  return { requisito, fechaExamen: m.fecha_examen, tipoExamen: m.tipo_examen, concepto: m.concepto, autorizacion: m.autorizacion };
}

export function aColumnaMetadatos(m: MetadatosArchivo | null): NonNullable<Json> {
  if (!m) return {};
  if (m.requisito === 'arl_afiliacion') return { clase_riesgo: m.claseRiesgo, fecha_expedicion: m.fechaExpedicion };
  return { fecha_examen: m.fechaExamen, tipo_examen: m.tipoExamen, concepto: m.concepto, autorizacion: { ...m.autorizacion } };
}
