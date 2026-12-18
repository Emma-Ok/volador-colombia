/**
 * Contratos de la Fase 3, paso 3: identificación de peligros (GTC 45) por el trabajador.
 *
 * El trabajador la registra una sola vez por curso, después de aprobar la evaluación. Si el curso la exige
 * (`requiere_peligros`), el certificado se emite al guardarla.
 * En el navegador: `import type` de estos tipos y las constantes de `@volador/shared/reglas` (sin zod).
 */
import { z } from 'zod';
import { CATEGORIAS_PELIGRO, LIMITES_PELIGROS, NIVELES_PELIGRO } from './reglas.ts';
import { errorRespuestaAbierta } from './peligrosAbiertos.ts';

/** Texto libre opcional: se recorta y vacío equivale a no enviarlo. */
function textoOpcional(max: number, mensaje: string) {
  return z
    .string()
    .trim()
    .max(max, mensaje)
    .optional()
    .transform((value) => value || undefined);
}

export const PeligroCatalogoSchema = z.object({
  id: z.uuid(),
  categoria: z.enum(CATEGORIAS_PELIGRO),
  nombre: z.string(),
});
export type PeligroCatalogo = z.infer<typeof PeligroCatalogoSchema>;

export const IdentificacionItemPayloadSchema = z.object({
  peligroId: z.uuid(),
  descripcion: textoOpcional(LIMITES_PELIGROS.descripcion, 'La descripción es muy larga.'),
  nivelPercibido: z.enum(NIVELES_PELIGRO, 'Elige el nivel que percibes: bajo, medio o alto.'),
  controlSugerido: textoOpcional(LIMITES_PELIGROS.control, 'El control sugerido es muy largo.'),
});
export type IdentificacionItemPayload = z.infer<typeof IdentificacionItemPayloadSchema>;

export const IdentificacionPayloadSchema = z.object({
  cursoId: z.uuid(),
  area: z.string().trim().min(1, 'Escribe el área o frente de trabajo.').max(LIMITES_PELIGROS.area, 'El área es muy larga.'),
  actividad: z.string().trim().min(1, 'Escribe la actividad que realizas.').max(LIMITES_PELIGROS.actividad, 'La actividad es muy larga.'),
  observaciones: textoOpcional(LIMITES_PELIGROS.observaciones, 'Las observaciones son muy largas.'),
  items: z
    .array(IdentificacionItemPayloadSchema)
    .min(1, 'Marca al menos un peligro.')
    .max(LIMITES_PELIGROS.maxItems)
    .refine((items) => new Set(items.map((i) => i.peligroId)).size === items.length, 'Cada peligro va una sola vez.'),
});
export type IdentificacionPayload = z.input<typeof IdentificacionPayloadSchema>;
export type IdentificacionPayloadValidado = z.output<typeof IdentificacionPayloadSchema>;

/** Respuesta abierta: de 20 a 2000 caracteres (el mensaje sale de `errorRespuestaAbierta`, el mismo del navegador). */
const respuestaAbierta = z
  .string('Responde esta pregunta.')
  .trim()
  .superRefine((texto, ctx) => {
    const error = errorRespuestaAbierta(texto);
    if (error) ctx.addIssue({ code: 'custom', message: error });
  });

/** Identificación en modo `abierta` (inducción): tres respuestas de texto; la persona la completan los datos precargados. */
export const IdentificacionAbiertaPayloadSchema = z.object({
  cursoId: z.uuid(),
  modo: z.literal('abierta'),
  respuestas: z.object({ peligros_puesto: respuestaAbierta, peligros_urgentes: respuestaAbierta, recomendaciones: respuestaAbierta }),
});
export type IdentificacionAbiertaPayload = z.input<typeof IdentificacionAbiertaPayloadSchema>;
export type IdentificacionAbiertaValidada = z.output<typeof IdentificacionAbiertaPayloadSchema>;

/** Lo que acepta `POST …/cursos/:id/peligros`: el catálogo GTC 45 (por defecto) o las preguntas abiertas. */
export const EnvioPeligrosPayloadSchema = z.union([IdentificacionAbiertaPayloadSchema, IdentificacionPayloadSchema]);

export type EnvioPeligrosValidado = z.output<typeof EnvioPeligrosPayloadSchema>;

export const DatosPersonaPeligrosSchema = z.object({
  nombre: z.string(),
  documento: z.string(),
  tipoVinculacion: z.enum(['Trabajador', 'Contratista']),
  cargo: z.string().nullable(),
  empresaOrigen: z.string().nullable(),
});

export const IdentificacionItemResumenSchema = z.object({
  peligroId: z.uuid(),
  categoria: z.enum(CATEGORIAS_PELIGRO),
  peligro: z.string(),
  descripcion: z.string().nullable(),
  nivelPercibido: z.enum(NIVELES_PELIGRO),
  controlSugerido: z.string().nullable(),
});
export type IdentificacionItemResumen = z.infer<typeof IdentificacionItemResumenSchema>;

/** Identificación guardada (la ve el trabajador al terminar y el admin en el detalle). */
export const IdentificacionResumenSchema = z.object({
  area: z.string(),
  actividad: z.string(),
  observaciones: z.string().nullable(),
  /** ISO 8601. */
  fecha: z.string(),
  items: z.array(IdentificacionItemResumenSchema),
  /** Solo en modo `abierta` (inducción): las respuestas y los datos de la persona al enviar. */
  respuestas: z.record(z.string(), z.string()).nullable().optional(),
  datosPersona: DatosPersonaPeligrosSchema.nullable().optional(),
});
export type IdentificacionResumen = z.infer<typeof IdentificacionResumenSchema>;

export const RegistroPeligrosResultadoSchema = z.object({
  identificacion: IdentificacionResumenSchema,
  /** Certificado emitido al guardar (si con esto el programa quedó completo); `null` si no. */
  certificadoCodigo: z.string().nullable(),
});
export type RegistroPeligrosResultado = z.infer<typeof RegistroPeligrosResultadoSchema>;
