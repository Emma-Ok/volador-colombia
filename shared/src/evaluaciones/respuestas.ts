/**
 * Respuestas de las evaluaciones de una persona, para el panel (solo rol `sst`; dato personal sensible, Ley 1581).
 * Solo lectura: enunciados y opciones salen de las preguntas del intento (las de la versión que la persona
 * respondió), nunca de la versión publicada hoy.
 */
import { z } from 'zod';
import { TIPOS_PREGUNTA } from '../reglas.ts';

export const RespuestaPregunta = z.object({
  preguntaId: z.string(),
  /** Posición en que se le mostró la pregunta (1…n). */
  orden: z.number().int(),
  tipo: z.enum(TIPOS_PREGUNTA),
  enunciado: z.string(),
  opciones: z.array(z.object({ id: z.string(), texto: z.string(), correcta: z.boolean() })),
  /** La opción marcada si fue una sola; `null` si no marcó ninguna o marcó varias (ver `opcionesElegidasIds`). */
  opcionElegidaId: z.string().nullable(),
  opcionesElegidasIds: z.array(z.string()),
  /** Respuesta escrita (preguntas abiertas). */
  texto: z.string().nullable(),
  /** `null`: la pregunta no se califica sola (abierta, EPP según el cargo). */
  acerto: z.boolean().nullable(),
});
export type RespuestaPregunta = z.infer<typeof RespuestaPregunta>;

export const IntentoEvaluacionDetalle = z.object({
  intentoId: z.string(),
  moduloId: z.string(),
  moduloTitulo: z.string(),
  /** Número de la versión de la evaluación que respondió (`evaluacion_versiones.version`). */
  versionEvaluacion: z.number().int(),
  /** 1 = el primero de esa persona en ese módulo (cuenta también los archivados y los de ciclos anteriores). */
  numeroIntento: z.number().int(),
  fecha: z.iso.datetime({ offset: true }),
  puntaje: z.number(),
  total: z.number(),
  aprobado: z.boolean(),
  /** Archivado al agotar los intentos (sigue siendo historial). */
  archivado: z.boolean(),
  /** `false`: intento anterior al registro de respuestas (no hay detalle por pregunta). */
  conDetalle: z.boolean(),
  respuestas: z.array(RespuestaPregunta),
});
export type IntentoEvaluacionDetalle = z.infer<typeof IntentoEvaluacionDetalle>;

export const RespuestasPersona = z.object({
  personaId: z.string(),
  /** Del más reciente al más antiguo. */
  intentos: z.array(IntentoEvaluacionDetalle),
});
export type RespuestasPersona = z.infer<typeof RespuestasPersona>;
