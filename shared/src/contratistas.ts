/**
 * Requisitos documentales del contratista (0013): documentos adjuntos y esquema de vacunación. Los estados los
 * decide el servidor; el responsable SST los aprueba o rechaza desde el panel (0014).
 *
 * En el navegador: `import type` de estos tipos y constantes de `@volador/shared/reglas` (sin cargar zod).
 */
import { z } from 'zod';
import {
  COLUMNAS_CONTRATISTA,
  ESTADOS_CONTRATISTA,
  ESTADOS_REQUISITO,
  REGLAS_CONTRATISTAS,
  LIMITES_VACUNAS,
  REGLAS_DOCUMENTOS,
  REQUISITOS_CONTRATISTA,
  SEMAFOROS,
} from './reglas.ts';
import { ClaseRiesgoARL, MetadatosARL } from './contratistas/documentos.ts';
import { VacunaContratista } from './contratistas/vacunas.ts';
import { SituacionPersonaSchema } from './situacion.ts';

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
  /** Solo el certificado de ARL. El concepto médico no viaja aquí: se pide aparte y queda auditado. */
  arl: MetadatosARL.nullable(),
});
export type ArchivoRequisito = z.infer<typeof ArchivoRequisitoSchema>;

export const RequisitoEstadoSchema = z.object({
  requisito: z.enum(REQUISITOS_CONTRATISTA),
  estado: z.enum(ESTADOS_REQUISITO),
  /** Seguridad social, ARL y aptitud médica (o vigencia del programa): fecha hasta la que está vigente (aaaa-mm-dd). */
  fechaVigencia: FechaSchema.nullable(),
  /** "No poseo este documento": motivo opcional del contratista. */
  noPoseeMotivo: z.string().nullable(),
  /** El responsable SST aceptó la novedad (cuenta como requisito cumplido para el certificado de ingreso). */
  novedadAceptada: z.boolean(),
  /** Motivo del último rechazo (el contratista vuelve a subir). */
  rechazoMotivo: z.string().nullable(),
  /** Archivos del más reciente al más antiguo. */
  archivos: z.array(ArchivoRequisitoSchema),
  /** La versión del programa permite declarar "No poseo este documento". */
  permiteNoPosee: z.boolean(),
  /** Días de vigencia desde el envío (`null`: no vence; la seguridad social pide su fecha). */
  vigenciaDias: z.number().int().nullable(),
  /** Solo vacunas: el estado de cada dosis. Las advertencias solo llegan al responsable SST. */
  vacuna: VacunaContratista.nullable(),
});
export type RequisitoEstado = z.infer<typeof RequisitoEstadoSchema>;

/** `GET /api/contratistas/documentos` y respuesta de subir / "No poseo". Uno por requisito, en orden fijo. */
export const DocumentosContratistaSchema = z.object({ requisitos: z.array(RequisitoEstadoSchema) });
export type DocumentosContratista = z.infer<typeof DocumentosContratistaSchema>;

/** `POST …/documentos/:requisito/no-posee`. */
export const NoPoseePayloadSchema = z.object({ motivo: z.string().trim().max(REGLAS_DOCUMENTOS.maxMotivo).optional() }).strict();
export type NoPoseePayload = z.infer<typeof NoPoseePayloadSchema>;

/** Query de la subida: dosis y fecha (vacunas) o vigencia (seguridad social). */
export const SubidaQuerySchema = z.object({
  dosis: z.coerce.number().int().min(1).max(LIMITES_VACUNAS.dosis.max).optional(),
  fecha: FechaSchema.optional(),
  vigencia: FechaSchema.optional(),
});
export type SubidaQuery = z.infer<typeof SubidaQuerySchema>;

/** Cabecera `Idempotency-Key` de la subida (`REGLAS_DOCUMENTOS.cabeceraIdempotencia`): un UUID por archivo elegido. */
export const ClaveIdempotenciaSchema = z.uuid();
export type ClaveIdempotencia = z.infer<typeof ClaveIdempotenciaSchema>;

// ── Panel admin: pestaña Contratistas (0014) ────────────────────────────────────────────────────────────────

export const FiltrosContratistasSchema = z.object({
  empresa: z.uuid().optional(),
  estado: z.enum(ESTADOS_CONTRATISTA).optional(),
  novedades: z.literal('1').optional(),
  q: z.string().trim().max(80).optional(),
});
export type FiltrosContratistas = z.infer<typeof FiltrosContratistasSchema>;

export const EmpresaContratistaSchema = z.object({ id: z.uuid(), nombre: z.string(), nit: z.string() });
export type EmpresaContratista = z.infer<typeof EmpresaContratistaSchema>;

export const CertificadoIngresoSchema = z.object({
  codigo: z.string(),
  /** Emisión (`aaaa-mm-dd`, Bogotá). */
  fecha: FechaSchema,
  venceEl: FechaSchema.nullable(),
  revocado: z.boolean(),
  /** No revocado y sin vencer. */
  vigente: z.boolean(),
});
export type CertificadoIngreso = z.infer<typeof CertificadoIngresoSchema>;

export const ContratistaFilaSchema = z.object({
  id: z.uuid(),
  nombre: z.string(),
  cedula: z.string(),
  cargo: z.string().nullable(),
  empresaContratista: EmpresaContratistaSchema.nullable(),
  estado: z.enum(ESTADOS_CONTRATISTA),
  semaforo: z.record(z.enum(COLUMNAS_CONTRATISTA), z.enum(SEMAFOROS)),
  /** "No poseo este documento" sin aceptar todavía. */
  novedades: z.number().int().nonnegative(),
  formatos: z.object({ enviados: z.number().int(), total: z.number().int() }),
  certificado: CertificadoIngresoSchema.nullable(),
  seguridadSocialVence: FechaSchema.nullable(),
  /** Clase de riesgo del último certificado de ARL (1…5). */
  claseRiesgo: ClaseRiesgoARL.nullable(),
  /** Documentos que el contratista debe subir o corregir (también con el certificado de ingreso vigente). */
  documentosPendientes: z.number().int().nonnegative(),
});
export type ContratistaFila = z.infer<typeof ContratistaFilaSchema>;

export const AlertaVencimientoSchema = z.object({
  trabajadorId: z.uuid(),
  nombre: z.string(),
  tipo: z.enum(['certificado', 'seguridad_social', 'arl_afiliacion', 'aptitud_medica', 'vacuna_atrasada']),
  /** Último día de vigencia o, en una vacuna atrasada, último día del margen para la dosis. */
  venceEl: FechaSchema,
  /** Días que faltan (negativo: ya venció). */
  dias: z.number().int(),
});
export type AlertaVencimiento = z.infer<typeof AlertaVencimientoSchema>;

export const ContratistasAdminSchema = z.object({
  kpis: z.object({
    total: z.number().int(),
    certificados: z.number().int(),
    listos: z.number().int(),
    enRevision: z.number().int(),
    conNovedades: z.number().int(),
    porVencer: z.number().int(),
  }),
  empresas: z.array(EmpresaContratistaSchema),
  alertas: z.array(AlertaVencimientoSchema),
  filas: z.array(ContratistaFilaSchema),
  /** Hay programa activo de contratistas en la empresa. */
  conPrograma: z.boolean(),
});
export type ContratistasAdmin = z.infer<typeof ContratistasAdminSchema>;

export const RequisitoAdminSchema = RequisitoEstadoSchema.extend({
  novedadAt: z.string().nullable(),
  revisadoAt: z.string().nullable(),
  enviadoAt: z.string().nullable(),
});
export type RequisitoAdmin = z.infer<typeof RequisitoAdminSchema>;

export const ContratistaDetalleSchema = z.object({
  id: z.uuid(),
  nombre: z.string(),
  cedula: z.string(),
  cargo: z.string().nullable(),
  empresaContratista: EmpresaContratistaSchema.nullable(),
  situacion: SituacionPersonaSchema,
  estado: z.enum(ESTADOS_CONTRATISTA),
  evaluacion: z.object({
    aprobado: z.boolean(),
    puntaje: z.number().nullable(),
    total: z.number().nullable(),
    intentos: z.number().int(),
  }),
  formatos: z.array(
    z.object({ formatoId: z.uuid(), codigo: z.string(), titulo: z.string(), sensible: z.boolean(), enviadoAt: z.string().nullable() }),
  ),
  requisitos: z.array(RequisitoAdminSchema),
  claseRiesgo: ClaseRiesgoARL.nullable(),
  /** Nombres de los documentos por subir o corregir (también con el certificado vigente). */
  documentosPendientes: z.array(z.string()),
  certificado: CertificadoIngresoSchema.nullable(),
  /** Qué falta para generar el certificado (vacío = se puede generar). */
  faltantes: z.array(z.string()),
  correoHabilitado: z.boolean(),
});
export type ContratistaDetalle = z.infer<typeof ContratistaDetalleSchema>;

export const RechazoPayloadSchema = z.strictObject({
  motivo: z.string().trim().min(3, 'Escribe el motivo del rechazo.').max(REGLAS_CONTRATISTAS.maxMotivoRechazo),
});
export type RechazoPayload = z.infer<typeof RechazoPayloadSchema>;

export const GenerarCertificadoPayloadSchema = z.strictObject({
  vigenciaMeses: z.number().int().min(1).max(REGLAS_CONTRATISTAS.vigenciaMesesMax).optional(),
});
export type GenerarCertificadoPayload = z.infer<typeof GenerarCertificadoPayloadSchema>;

export const EnviarCertificadoPayloadSchema = z.strictObject({
  correos: z
    .array(z.string().trim().toLowerCase().pipe(z.email('Correo inválido.')))
    .min(1, 'Escribe al menos un correo.')
    .max(REGLAS_CONTRATISTAS.maxCorreos),
});
export type EnviarCertificadoPayload = z.infer<typeof EnviarCertificadoPayloadSchema>;

export const EnvioCertificadoSchema = z.object({ enviados: z.number().int() });
export type EnvioCertificado = z.infer<typeof EnvioCertificadoSchema>;
