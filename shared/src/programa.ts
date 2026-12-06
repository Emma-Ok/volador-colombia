/**
 * Contratos del programa unificado (`/sst`): la inducción con sus secciones y actividades, el estado de cada
 * actividad del trabajador y su progreso global. Lo calcula SIEMPRE el servidor (`GET /api/sst/programa`); el
 * panel lateral solo lo pinta.
 *
 * En el navegador: `import type` de estos tipos y constantes de `@volador/shared/reglas` (sin cargar zod).
 */
import { z } from 'zod';
import { ESTADOS_ACTIVIDAD, FORMATOS_ARCHIVO, MODALIDADES_ACTIVIDAD } from './reglas.ts';

// ── Actividades (unión discriminada por `tipo`) ──────────────────────────────────────────────────────────────

const ActividadBaseSchema = z.object({
  id: z.uuid(),
  seccionId: z.uuid(),
  /** Código del formato (p. ej. "SST-FOR-093"); `null` si no tiene. */
  codigo: z.string().nullable(),
  titulo: z.string(),
  descripcion: z.string().nullable(),
  orden: z.number().int().min(1),
  /** Cuenta para el certificado. */
  obligatoria: z.boolean(),
  /** Actividad que debe estar completa antes (si no, esta queda bloqueada). */
  dependeDe: z.uuid().nullable(),
});

export const FormatoConfigSchema = z.object({
  /** Ruta pública del archivo (p. ej. `/docs/sst/….docx`). */
  archivoUrl: z.string().min(1),
  formato: z.enum(FORMATOS_ARCHIVO),
  /** Tamaño en bytes. */
  peso: z.number().int().min(0),
  requiereFirma: z.boolean(),
  modalidad: z.enum(MODALIDADES_ACTIVIDAD).nullable(),
  /** Minutos estimados. */
  duracion: z.number().int().positive().nullable(),
  /** Nombre legible del archivo descargado. */
  nombreArchivo: z.string().nullable(),
});
export type FormatoConfig = z.infer<typeof FormatoConfigSchema>;

export const ActividadFormatoSchema = ActividadBaseSchema.extend({ tipo: z.literal('formato'), config: FormatoConfigSchema });
export const ActividadEnlaceSchema = ActividadBaseSchema.extend({
  tipo: z.literal('enlace'),
  config: z.object({ url: z.url() }),
});
export const ActividadVideoSchema = ActividadBaseSchema.extend({ tipo: z.literal('video'), cursoId: z.uuid() });
export const ActividadEvaluacionSchema = ActividadBaseSchema.extend({ tipo: z.literal('evaluacion'), cursoId: z.uuid() });
export const ActividadPeligrosSchema = ActividadBaseSchema.extend({ tipo: z.literal('peligros'), cursoId: z.uuid() });
export const ActividadAsistenciaSchema = ActividadBaseSchema.extend({
  tipo: z.literal('asistencia'),
  /** Se completa sola cuando se completa su actividad de origen. */
  config: z.object({ actividadOrigenId: z.uuid() }),
});

export const ActividadSchema = z.discriminatedUnion('tipo', [
  ActividadFormatoSchema,
  ActividadEnlaceSchema,
  ActividadVideoSchema,
  ActividadEvaluacionSchema,
  ActividadPeligrosSchema,
  ActividadAsistenciaSchema,
]);
export type Actividad = z.infer<typeof ActividadSchema>;
export type ActividadFormato = z.infer<typeof ActividadFormatoSchema>;
export type ActividadEnlace = z.infer<typeof ActividadEnlaceSchema>;
export type ActividadVideo = z.infer<typeof ActividadVideoSchema>;
export type ActividadEvaluacion = z.infer<typeof ActividadEvaluacionSchema>;
export type ActividadPeligros = z.infer<typeof ActividadPeligrosSchema>;
export type ActividadAsistencia = z.infer<typeof ActividadAsistenciaSchema>;

export const SeccionSchema = z.object({
  id: z.uuid(),
  nombre: z.string(),
  descripcion: z.string().nullable(),
  orden: z.number().int().min(1),
  actividades: z.array(ActividadSchema),
});
export type Seccion = z.infer<typeof SeccionSchema>;

export const ProgramaSchema = z.object({
  id: z.uuid(),
  nombre: z.string(),
  /** Proyecto u obra (cabecera del panel lateral). */
  proyecto: z.string().nullable(),
  secciones: z.array(SeccionSchema),
});
export type Programa = z.infer<typeof ProgramaSchema>;

// ── Estado del trabajador ────────────────────────────────────────────────────────────────────────────────────

export const EstadoActividadSchema = z.object({
  actividadId: z.uuid(),
  estado: z.enum(ESTADOS_ACTIVIDAD),
  /** Su dependencia (`dependeDe`) aún no está completa. */
  bloqueada: z.boolean(),
  /** ISO 8601. */
  completadaAt: z.string().nullable(),
});
export type EstadoActividad = z.infer<typeof EstadoActividadSchema>;

export const ProgresoProgramaSchema = z.object({
  completadas: z.number().int().min(0),
  total: z.number().int().min(0),
  /** Entero 0–100. */
  porcentaje: z.number().int().min(0).max(100),
  /** Primera actividad pendiente que se puede hacer ya; `null` si no queda ninguna. */
  siguienteActividadId: z.uuid().nullable(),
  /** El certificado se emite al completar todas las obligatorias. `codigo` solo si está vigente. */
  certificado: z.object({ disponible: z.boolean(), codigo: z.string().nullable() }),
});
export type ProgresoPrograma = z.infer<typeof ProgresoProgramaSchema>;

/** `GET /api/sst/programa` (y respuesta de `POST /api/sst/actividades/:id/completar`). */
export const ProgramaTrabajadorSchema = z.object({
  programa: ProgramaSchema,
  /** Uno por actividad, en el mismo orden que el programa. */
  estados: z.array(EstadoActividadSchema),
  progreso: ProgresoProgramaSchema,
});
export type ProgramaTrabajador = z.infer<typeof ProgramaTrabajadorSchema>;

/** Marcar como hecho un formato o un enlace no lleva datos, pero se exige `{}` (defensa CSRF). */
export const CompletarActividadPayloadSchema = z.object({}).strict();

// ── Cuenta (saludo del header) ───────────────────────────────────────────────────────────────────────────────

/** `GET /api/sst/cuenta`: siempre 200; `null` en lo que no tenga sesión. */
export const CuentaSchema = z.object({
  trabajador: z.object({ nombre: z.string() }).nullable(),
  admin: z.object({ nombre: z.string().nullable() }).nullable(),
});
export type Cuenta = z.infer<typeof CuentaSchema>;
