/**
 * Contratos de la capacitación obligatoria: sesión del trabajador y video con seguimiento de % visto (paso 1).
 * La evaluación y el certificado (Fase 2) están en `evaluacion.ts`; peligros y panel admin (Fase 3) en
 * `peligros.ts` y `admin.ts`.
 *
 * Única fuente de verdad de la forma de los datos entre `frontend/` y `backend/`: el backend valida con los
 * esquemas zod; las islas del navegador importan solo los tipos (`import type`) y las constantes de
 * `@volador/shared/reglas` (sin zod), para no cargar zod en el navegador.
 */
import { z } from 'zod';
import { AUDIENCIAS } from './reglas.ts';

export * from './reglas.ts';

// ── Entradas ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Cédula: se aceptan puntos y espacios ("1.234.567"); se guarda y se busca solo con dígitos. */
export const CedulaSchema = z
  .string()
  .transform((value) => value.replace(/[\s.,-]/g, ''))
  .pipe(z.string().regex(/^\d{5,15}$/, 'Escribe el número de cédula, solo números (5 a 15 dígitos).'));

/** `aaaa-mm-dd` de un día que existe en el calendario (rechaza 2023-02-30). */
export function esFechaIso(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return fecha.getUTCFullYear() === anio && fecha.getUTCMonth() === mes - 1 && fecha.getUTCDate() === dia;
}

/**
 * Fecha de expedición de la cédula (`aaaa-mm-dd`): segundo factor del login del trabajador. Desde 1900 y nunca
 * futura (se tolera un día por la zona horaria).
 */
export const FechaExpedicionSchema = z
  .string('Elige el día, el mes y el año de expedición.')
  .trim()
  .refine(esFechaIso, 'Elige el día, el mes y el año de expedición.')
  .refine((value) => value >= '1900-01-01', 'La fecha de expedición no es válida.')
  .refine((value) => Date.parse(`${value}T00:00:00Z`) <= Date.now() + 24 * 60 * 60 * 1000, 'La fecha de expedición no puede ser futura.');

export const LoginPayloadSchema = z.object({
  cedula: CedulaSchema,
  fechaExpedicion: FechaExpedicionSchema,
  codigoEmpresa: z.string().trim().toUpperCase().min(1, 'Escribe el código de tu empresa.').max(40, 'El código de empresa no es válido.'),
});
export type LoginPayload = z.infer<typeof LoginPayloadSchema>;

export const HeartbeatPayloadSchema = z.object({
  cursoId: z.uuid(),
  /** Posición actual del video (s). */
  posicion: z.number().finite().min(0),
  /** Segundos de reproducción real desde el último heartbeat aceptado (entero; el resto lo acumula el cliente). */
  delta: z.number().int(),
});
export type HeartbeatPayload = z.infer<typeof HeartbeatPayloadSchema>;

// ── Salidas ──────────────────────────────────────────────────────────────────────────────────────────────────

export const SesionTrabajadorSchema = z.object({
  trabajadorId: z.uuid(),
  empresaId: z.uuid(),
  nombre: z.string(),
  /** Trabajador o contratista (0012): decide su programa, su API y a dónde va después del login. */
  audiencia: z.enum(AUDIENCIAS),
});
export type SesionTrabajador = z.infer<typeof SesionTrabajadorSchema>;

export const ProgresoVideoSchema = z.object({
  cursoId: z.uuid(),
  segundosVistos: z.number().int().min(0),
  maxPosicion: z.number().int().min(0),
  /** 0–100 con dos decimales. */
  porcentaje: z.number().min(0).max(100),
  completado: z.boolean(),
});
export type ProgresoVideo = z.infer<typeof ProgresoVideoSchema>;

export const CursoResumenSchema = z.object({
  id: z.uuid(),
  titulo: z.string(),
  subtitulo: z.string().nullable(),
});
export type CursoResumen = z.infer<typeof CursoResumenSchema>;

export const CursoDetalleSchema = CursoResumenSchema.extend({
  /** Video propio (`null` si el módulo usa Stream: `streamId`). */
  videoUrl: z.url().nullable(),
  /**
   * Video en Cloudflare Stream (`VIDEO_PROVIDER=stream` + `CF_STREAM_VIDEO_ID`, recorrido de contratistas): el
   * reproductor usa el iframe de Stream con el mismo seguimiento. `null` = el reproductor propio con `videoUrl`.
   */
  streamId: z
    .string()
    .regex(/^[a-f0-9]{32}$/)
    .nullable(),
  /**
   * Manifiesto HLS del video de Stream (con `PUBLIC_STREAM_CUSTOMER_CODE`): el reproductor propio lo reproduce con
   * hls.js (o HLS nativo en Safari), sin barra para adelantar. `null` con `streamId` = iframe de Stream.
   */
  hlsUrl: z.url().nullable().default(null),
  duracionSeg: z.number().int().positive(),
  porcentajeMinimo: z.number().int().min(1).max(100),
  progreso: ProgresoVideoSchema,
});
export type CursoDetalle = z.infer<typeof CursoDetalleSchema>;

/** Cuerpo de toda respuesta de error de la API. `message` está en español y se puede mostrar tal cual. */
/** Cuerpo de toda respuesta de error de la API: `codigo` estable (para el programa) y `mensaje` en español (para la persona). */
export const ApiErrorSchema = z.object({
  codigo: z.string(),
  mensaje: z.string(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;
