/**
 * Contratos de la evaluación dentro de la app y del certificado con QR de verificación (el certificado se emite al
 * completar todas las actividades obligatorias del programa, ver `programa.ts`).
 *
 * Regla: la calificación ocurre SOLO en el backend. Ningún contrato de salida lleva la respuesta correcta
 * (`es_correcta`): `PreguntaPublica` solo tiene enunciado y opciones.
 * En el navegador: `import type` de estos tipos (sin cargar zod).
 */
import { z } from 'zod';

// ── Evaluación ───────────────────────────────────────────────────────────────────────────────────────────────

/** Opción tal como la ve el trabajador: sin indicar si es la correcta. */
export const OpcionPublicaSchema = z.object({
  id: z.uuid(),
  texto: z.string(),
});
export type OpcionPublica = z.infer<typeof OpcionPublicaSchema>;

/** Pregunta tal como la ve el trabajador. NUNCA incluye `es_correcta`. */
export const PreguntaPublicaSchema = z.object({
  id: z.uuid(),
  enunciado: z.string(),
  opciones: z.array(OpcionPublicaSchema).min(2),
});
export type PreguntaPublica = z.infer<typeof PreguntaPublicaSchema>;

/** Intento abierto: preguntas elegidas al azar (y opciones barajadas). Reabrirlo devuelve las mismas preguntas. */
export const IntentoActivoSchema = z.object({
  intentoId: z.uuid(),
  preguntas: z.array(PreguntaPublicaSchema).min(1),
  /** 1 = primer intento (cuenta solo los intentos no archivados). */
  intentoNumero: z.number().int().min(1),
  maxIntentos: z.number().int().min(1),
});
export type IntentoActivo = z.infer<typeof IntentoActivoSchema>;

/** Respuestas de un intento: exactamente una opción por cada pregunta del intento. */
export const EnviarRespuestasPayloadSchema = z.object({
  intentoId: z.uuid(),
  respuestas: z
    .array(z.object({ preguntaId: z.uuid(), opcionId: z.uuid() }))
    .min(1, 'Responde todas las preguntas.')
    .max(100),
});
export type EnviarRespuestasPayload = z.infer<typeof EnviarRespuestasPayloadSchema>;

/** Resultado calificado por el servidor. No revela cuáles respuestas eran las correctas. */
export const ResultadoIntentoSchema = z.object({
  aprobado: z.boolean(),
  /** Respuestas correctas. */
  puntaje: z.number().int().min(0),
  total: z.number().int().min(1),
  /** Correctas necesarias para aprobar. */
  notaMinima: z.number().int().min(1),
  intentosRestantes: z.number().int().min(0),
  /** Código del certificado si con esta aprobación el programa quedó completo (si no, `null`). */
  certificadoCodigo: z.string().nullable(),
  /** Agotó los intentos sin aprobar: el video se reinició y debe volver a verlo (tendrá intentos nuevos). */
  debeReverVideo: z.boolean(),
});
export type ResultadoIntento = z.infer<typeof ResultadoIntentoSchema>;

// ── Certificado ──────────────────────────────────────────────────────────────────────────────────────────────

/** Formato del código: 'VC-' + año + '-' + 8 caracteres sin ambiguos (sin 0/O/1/I). */
export const CODIGO_CERTIFICADO_REGEX = /^VC-\d{4}-[A-HJ-NP-Z2-9]{8}$/;

/** Verificación pública (sin sesión) de un certificado: datos mínimos y la cédula enmascarada. */
export const CertificadoPublicoSchema = z.object({
  codigo: z.string(),
  /** `false` si el certificado fue revocado. */
  valido: z.boolean(),
  nombre: z.string(),
  /** Solo los últimos 4 dígitos: "****0777". */
  cedulaEnmascarada: z.string(),
  curso: z.string(),
  empresa: z.string(),
  /** Fecha de emisión en Colombia (America/Bogota), ISO `aaaa-mm-dd`. */
  fecha: z.iso.date(),
  /** Fecha de la revocación (America/Bogota, `aaaa-mm-dd`) o `null` si está vigente. */
  revocadoFecha: z.iso.date().nullable(),
});
export type CertificadoPublico = z.infer<typeof CertificadoPublicoSchema>;
