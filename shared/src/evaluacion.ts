/**
 * Contratos de la evaluación dentro de la app y del certificado con QR de verificación (el certificado se emite al
 * completar todas las actividades obligatorias del programa, ver `programa.ts`).
 *
 * Regla: la calificación ocurre SOLO en el backend. Ningún contrato de salida lleva la respuesta correcta
 * (`es_correcta`): `PreguntaPublica` solo tiene enunciado y opciones.
 * En el navegador: `import type` de estos tipos (sin cargar zod).
 */
import { z } from 'zod';
import { DESEMPENOS, MAX_RESPUESTA_ABIERTA, REGLAS_CONTENIDO, TIPOS_PREGUNTA } from './reglas.ts';

// ── Evaluación ───────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Opción tal como la ve el trabajador: sin indicar si es la correcta. En `grupos` lleva el id del grupo al que
 * pertenece (para mostrarla dentro de él; no dice si es correcta).
 */
export const OpcionPublicaSchema = z.object({
  id: z.uuid(),
  texto: z.string(),
  grupo: z.string().min(1).max(40).optional(),
});
export type OpcionPublica = z.infer<typeof OpcionPublicaSchema>;

/**
 * Grupo de una pregunta `grupos`: el trabajador marca `seleccionar` opciones de ese grupo. Sin `titulo` (vacío), la
 * vista muestra «Grupo N» (`tituloDeGrupo`).
 */
export const GrupoPreguntaSchema = z.object({
  id: z.string().min(1).max(40),
  titulo: z.string().max(REGLAS_CONTENIDO.maxTextoOpcion),
  seleccionar: z.number().int().min(1).max(REGLAS_CONTENIDO.maxOpciones),
});
export type GrupoPregunta = z.infer<typeof GrupoPreguntaSchema>;

/**
 * Pregunta tal como la ve el trabajador. NUNCA incluye `es_correcta`. En `grupos` cada opción dice su grupo y solo se
 * elige dentro de él (el servidor responde 400 a una opción puesta en otro grupo, sin gastar el intento).
 */
export const PreguntaPublicaSchema = z.object({
  id: z.uuid(),
  tipo: z.enum(TIPOS_PREGUNTA),
  enunciado: z.string(),
  /** Indicación corta debajo del enunciado (la del formato). */
  ayuda: z.string().nullable(),
  /** `multiple_n`: cuántas opciones elegir. */
  seleccionar: z.number().int().min(1).nullable(),
  /** `grupos`: los grupos en su orden. */
  grupos: z.array(GrupoPreguntaSchema).nullable(),
  /** `false`: se guarda pero no cuenta en la nota automática (la revisa el responsable SST). */
  califica: z.boolean(),
  /** Vacío en `abierta`. Barajadas, salvo las fijas ("Todas las anteriores", "No aplica") que van al final. */
  opciones: z.array(OpcionPublicaSchema),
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

/**
 * Respuesta a una pregunta, según su tipo: `opcionIds` (unica: una; multiple_exacta: una o más; multiple_n:
 * `seleccionar`), `grupos` ({grupoId: opcionIds}) o `texto` (abierta). El servidor valida que encaje con la pregunta.
 */
export const RespuestaPayloadSchema = z.object({
  preguntaId: z.uuid(),
  opcionIds: z.array(z.uuid()).max(30).optional(),
  grupos: z.record(z.string().min(1).max(40), z.array(z.uuid()).max(30)).optional(),
  texto: z.string().trim().max(MAX_RESPUESTA_ABIERTA).optional(),
});
export type RespuestaPayload = z.infer<typeof RespuestaPayloadSchema>;

/** Respuestas de un intento: exactamente una por cada pregunta del intento. */
export const EnviarRespuestasPayloadSchema = z.object({
  intentoId: z.uuid(),
  respuestas: z.array(RespuestaPayloadSchema).min(1, 'Responde todas las preguntas.').max(100),
});
export type EnviarRespuestasPayload = z.infer<typeof EnviarRespuestasPayloadSchema>;

/** Resultado calificado por el servidor. No revela cuáles respuestas eran las correctas. */
export const ResultadoIntentoSchema = z.object({
  aprobado: z.boolean(),
  /** Respuestas correctas (solo cuentan las preguntas que se califican solas). */
  puntaje: z.number().int().min(0),
  /**
   * Puntos de las preguntas que se califican solas (sin las que revisa el responsable: «8 de 10, 2 para revisar»).
   * En los intentos anteriores a esta regla se guardó el total con todas.
   */
  total: z.number().int().min(1),
  /**
   * Nota mínima configurada, sobre el total de puntos con todas las preguntas (p. ej. 10 de 12). Con preguntas que
   * no se califican se exige la misma proporción sobre `total` (`apruebaIntento`).
   */
  notaMinima: z.number().int().min(1),
  /** Puntaje mínimo para aprobar sobre `total` (p. ej. 9 de 10 con nota mínima 10 de 12 y 2 para revisar). */
  minimoParaAprobar: z.number().int().min(0).optional(),
  /** Nota de 0 a 10 con un decimal: puntaje × 10 / total. */
  nota: z.number().min(0).max(10),
  /** Escala del formato: insatisfactorio (0–7 de 12), bueno (8–9), alto desempeño (10–12). */
  desempeno: z.enum(DESEMPENOS),
  /** Preguntas guardadas que no se califican solas (las revisa el responsable SST). */
  pendientesRevision: z.number().int().min(0),
  intentosRestantes: z.number().int().min(0),
  /** Código del certificado si con esta aprobación el programa quedó completo (si no, `null`). */
  certificadoCodigo: z.string().nullable(),
  /** Agotó los intentos sin aprobar: el video se reinició y debe volver a verlo (tendrá intentos nuevos). */
  debeReverVideo: z.boolean(),
});
export type ResultadoIntento = z.infer<typeof ResultadoIntentoSchema>;

// ── Certificado ──────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Formato del código: 'VC-' + año + '-' + 8 caracteres sin ambiguos (sin 0/O/1/I), o el consecutivo del certificado de
 * inducción ('IND-0001', 'IND-0002'…, 0040).
 */
export const CODIGO_CERTIFICADO_REGEX = /^(?:VC-\d{4}-[A-HJ-NP-Z2-9]{8}|IND-\d{4,9})$/;

/** Certificado del programa «Inducción de trabajadores y contratistas»: su clase, su prefijo, su título y su intensidad inicial. */
export const CERTIFICADO_INDUCCION = {
  clase: 'induccion_trabajadores_contratistas',
  prefijo: 'IND',
  titulo: 'Certificado de inducción de trabajadores y contratistas',
  intensidadInicialHoras: 1,
} as const;

/** Clases de certificado que llevan `clase` en su snapshot (`certificados.datos`); la inducción de trabajadores no tiene clase. */
export const CLASES_CERTIFICADO = ['ingreso_contratista', CERTIFICADO_INDUCCION.clase] as const;
export const ClaseCertificadoSchema = z.enum(CLASES_CERTIFICADO);
export type ClaseCertificado = z.infer<typeof ClaseCertificadoSchema>;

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
  /** Certificado de ingreso de contratistas (0014): último día de vigencia; `null` = sin vencimiento. */
  venceEl: z.iso.date().nullable(),
  /** Empresa contratista del snapshot (certificado de ingreso). */
  empresaContratista: z.string().nullable(),
});
export type CertificadoPublico = z.infer<typeof CertificadoPublicoSchema>;
