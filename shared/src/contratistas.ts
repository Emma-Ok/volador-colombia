/**
 * Requisitos documentales del contratista (0013): documentos adjuntos y esquema de vacunación. Los estados los
 * decide el servidor; el responsable SST los aprueba o rechaza desde el panel (0014).
 *
 * En el navegador: `import type` de estos tipos y constantes de `@volador/shared/reglas` (sin cargar zod).
 */
import { z } from 'zod';
import { ESTADOS_REQUISITO, ESTADOS_VACUNA, REGLAS_DOCUMENTOS, REQUISITOS_CONTRATISTA } from './reglas.ts';

const FechaSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Un archivo subido (el historial se conserva: un rechazo no borra lo anterior). */
export const ArchivoRequisitoSchema = z.object({
  id: z.uuid(),
  /** Solo vacunas: número de dosis (1…N). */
  dosis: z.number().int().min(1).nullable(),
  /** Solo vacunas: fecha de aplicación de la dosis (aaaa-mm-dd). */
  fecha: FechaSchema.nullable(),
  nombre: z.string(),
  tipo: z.enum(REGLAS_DOCUMENTOS.tipos),
  bytes: z.number().int().min(1),
  /** ISO 8601. */
  subidoAt: z.string(),
});
export type ArchivoRequisito = z.infer<typeof ArchivoRequisitoSchema>;

export const RequisitoEstadoSchema = z.object({
  requisito: z.enum(REQUISITOS_CONTRATISTA),
  estado: z.enum(ESTADOS_REQUISITO),
  /** Seguridad social / ARL: fecha hasta la que está vigente (aaaa-mm-dd). */
  fechaVigencia: FechaSchema.nullable(),
  /** "No poseo este documento": motivo opcional del contratista. */
  noPoseeMotivo: z.string().nullable(),
  /** El responsable SST aceptó la novedad (cuenta como requisito cumplido para el certificado de ingreso). */
  novedadAceptada: z.boolean(),
  /** Motivo del último rechazo (el contratista vuelve a subir). */
  rechazoMotivo: z.string().nullable(),
  /** Archivos del más reciente al más antiguo. */
  archivos: z.array(ArchivoRequisitoSchema),
  /** Solo vacunas: dosis exigidas y estado del esquema según las dosis con soporte. */
  dosisRequeridas: z.number().int().min(1).nullable(),
  estadoVacuna: z.enum(ESTADOS_VACUNA).nullable(),
});
export type RequisitoEstado = z.infer<typeof RequisitoEstadoSchema>;

/** `GET /api/contratistas/documentos` y respuesta de subir / "No poseo". Uno por requisito, en orden fijo. */
export const DocumentosContratistaSchema = z.object({ requisitos: z.array(RequisitoEstadoSchema) });
export type DocumentosContratista = z.infer<typeof DocumentosContratistaSchema>;

/** `POST …/documentos/:requisito/no-posee`. */
export const NoPoseePayloadSchema = z
  .object({ motivo: z.string().trim().max(REGLAS_DOCUMENTOS.maxMotivo).optional() })
  .strict();
export type NoPoseePayload = z.infer<typeof NoPoseePayloadSchema>;

/** Query de la subida: dosis y fecha (vacunas) o vigencia (seguridad social). */
export const SubidaQuerySchema = z.object({
  dosis: z.coerce.number().int().min(1).max(3).optional(),
  fecha: FechaSchema.optional(),
  vigencia: FechaSchema.optional(),
});
export type SubidaQuery = z.infer<typeof SubidaQuerySchema>;
