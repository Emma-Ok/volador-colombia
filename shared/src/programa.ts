/**
 * Contratos del programa unificado (`/sst`): la inducción con sus secciones y actividades, el estado de cada
 * actividad del trabajador y su progreso global. Lo calcula SIEMPRE el servidor (`GET /api/sst/programa`); el
 * panel lateral solo lo pinta.
 *
 * En el navegador: `import type` de estos tipos y constantes de `@volador/shared/reglas` (sin cargar zod).
 */
import { z } from 'zod';
import { MODOS_PELIGROS } from './peligrosAbiertos.ts';
import {
  AUDIENCIAS,
  ACTIVIDADES_DOCUMENTO,
  ESTADOS_ACTIVIDAD,
  FORMATOS_ARCHIVO,
  MODALIDADES_ACTIVIDAD,
  PASOS_MODULO,
  REGLAS_REQUISITO,
  VACUNAS,
  type ConfigDocumento,
} from './reglas.ts';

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

export const ActividadFormatoSchema = ActividadBaseSchema.extend({
  tipo: z.literal('formato'),
  config: FormatoConfigSchema,
  /**
   * Formato digital (0010): se diligencia y firma en la app y se completa solo al enviarlo (la descarga en blanco
   * no cuenta). `null` = formato de descarga que el trabajador marca como hecho (p. ej. la matriz de perfil).
   */
  formatoId: z.uuid().nullable(),
});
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

/**
 * Módulo (0008): un curso recorrido en una sola actividad. Video (siempre) → evaluación (si `evaluacion`) →
 * identificación de peligros (si `peligros`) → asistencia automática. Con `formularioAsistencia` (0034) la asistencia
 * es un formulario que la persona responde justo después del video. Cuenta como UNA actividad del programa.
 */
export const ActividadModuloSchema = ActividadBaseSchema.extend({
  tipo: z.literal('modulo'),
  cursoId: z.uuid(),
  config: z.object({
    evaluacion: z.boolean(),
    peligros: z.boolean(),
    formularioAsistencia: z.boolean().optional(),
    /** Cómo se identifican los peligros (0041). Sin valor = `catalogo` (GTC 45). */
    peligrosModo: z.enum(MODOS_PELIGROS).optional(),
  }),
});

/**
 * Documento del contratista (0013): se adjunta en la app (o se declara "No poseo este documento"). Se completa sola
 * cuando todos sus requisitos están enviados, aprobados o con novedad; un rechazo la devuelve a en progreso.
 */
export const ActividadDocumentoSchema = ActividadBaseSchema.extend({
  tipo: z.literal('documento'),
  config: z.object({
    requisito: z.enum(ACTIVIDADES_DOCUMENTO),
    vigenciaDias: z.number().int().min(1).max(REGLAS_REQUISITO.maxVigenciaDias).nullable(),
    permiteNoPosee: z.boolean(),
    dosis: z
      .partialRecord(z.enum(VACUNAS), z.number().int().min(1).max(REGLAS_REQUISITO.maxDosis))
      .refine((d) => Object.keys(d).length > 0, 'Al menos una vacuna.')
      .nullable(),
  }) satisfies z.ZodType<ConfigDocumento>,
});

export const ActividadSchema = z.discriminatedUnion('tipo', [
  ActividadModuloSchema,
  ActividadDocumentoSchema,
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
export type ActividadModulo = z.infer<typeof ActividadModuloSchema>;
export type ActividadDocumento = z.infer<typeof ActividadDocumentoSchema>;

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

/** Un paso de un módulo con su estado. La asistencia se completa sola al terminar los demás, salvo `conFormulario`. */
export const EstadoPasoSchema = z.object({
  paso: z.enum(PASOS_MODULO),
  estado: z.enum(ESTADOS_ACTIVIDAD),
  /** ISO 8601. */
  completadaAt: z.string().nullable(),
  /** Solo la asistencia: la responde la persona en un formulario (0034). */
  conFormulario: z.literal(true).optional(),
});
export type EstadoPaso = z.infer<typeof EstadoPasoSchema>;

export const EstadoActividadSchema = z.object({
  actividadId: z.uuid(),
  estado: z.enum(ESTADOS_ACTIVIDAD),
  /** Su dependencia (`dependeDe`) aún no está completa. */
  bloqueada: z.boolean(),
  /** ISO 8601. */
  completadaAt: z.string().nullable(),
  /** Solo los módulos: sus pasos en orden (`null` en las demás actividades). */
  pasos: z.array(EstadoPasoSchema).nullable(),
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

/** Paso de la inducción general en que va la persona (`pendiente` = aún no empieza el video). */
export const PASOS_INDUCCION_RESUMEN = ['pendiente', 'video', 'evaluacion', 'peligros', 'completada'] as const;

export const InduccionResumenSchema = z.object({
  paso: z.enum(PASOS_INDUCCION_RESUMEN),
  /** Solo en el paso `video`: avance del video (entero 0–100). */
  porcentajeVideo: z.number().int().min(0).max(100).optional(),
  /** Código IND- del certificado, cuando ya lo tiene. */
  certificadoCodigo: z.string().nullable(),
});
export type InduccionResumen = z.infer<typeof InduccionResumenSchema>;

/** `GET /api/sst/programa` (y respuesta de `POST /api/sst/actividades/:id/completar`). */
export const ProgramaTrabajadorSchema = z.object({
  programa: ProgramaSchema,
  /** Uno por actividad, en el mismo orden que el programa. */
  estados: z.array(EstadoActividadSchema),
  progreso: ProgresoProgramaSchema,
  /**
   * Solo si la inducción general (audiencia `induccion`) está publicada para la empresa: dónde va esta persona. No suma
   * al N/total ni al porcentaje del programa y el "Continuar" del programa no la incluye (0041).
   */
  induccion: InduccionResumenSchema.optional(),
});
export type ProgramaTrabajador = z.infer<typeof ProgramaTrabajadorSchema>;

/** Marcar como hecho un formato o un enlace no lleva datos, pero se exige `{}` (defensa CSRF). */
export const CompletarActividadPayloadSchema = z.object({}).strict();

// ── Cuenta (saludo del header) ───────────────────────────────────────────────────────────────────────────────

/** `GET /api/sst/cuenta`: siempre 200; `null` en lo que no tenga sesión. */
export const CuentaSchema = z.object({
  trabajador: z.object({ nombre: z.string(), audiencia: z.enum(AUDIENCIAS) }).nullable(),
  admin: z.object({ nombre: z.string().nullable() }).nullable(),
});
export type Cuenta = z.infer<typeof CuentaSchema>;
