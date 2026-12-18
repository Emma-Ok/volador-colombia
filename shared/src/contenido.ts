/**
 * Gestor de contenido del panel (rol `sst` edita; `consulta` solo ve): evaluaciones versionadas.
 *
 * Las claves (`esCorrecta`, `grupo` de cada opción) viajan SOLO en estos contratos del panel; el trabajador recibe
 * `PreguntaPublica` (ver `evaluacion.ts`). La vista previa del panel también usa `PreguntaPublica`.
 */
import { z } from 'zod';
import { FormularioAsistencia } from './asistencia/formulario.ts';
import { GrupoPreguntaSchema, PreguntaPublicaSchema } from './evaluacion.ts';
import { erroresPregunta } from './contenidoReglas.ts';
import {
  ACTIVIDADES_DOCUMENTO,
  AUDIENCIAS,
  DIRECCIONES,
  ESTADOS_VERSION,
  ESTADOS_VIDEO,
  MODOS_NOTA,
  REGLAS_CONTENIDO,
  REGLAS_REQUISITO,
  REGLAS_VIDEO,
  TIPOS_PREGUNTA,
  VACUNAS,
} from './reglas.ts';
import { SeccionSchema } from './programa.ts';

export { erroresPregunta, erroresVersion } from './contenidoReglas.ts';

const texto = (max: number) => z.string().trim().min(1, 'Escribe el texto.').max(max);

// ── Preguntas ────────────────────────────────────────────────────────────────────────────────────────────────

export const OpcionEditableSchema = z.object({
  texto: texto(REGLAS_CONTENIDO.maxTextoOpcion),
  esCorrecta: z.boolean(),
  /** Solo en `grupos`: id del grupo al que pertenece. */
  grupo: z.string().min(1).max(40).nullable().default(null),
  /** Queda al final aunque se barajen las demás ("Todas las anteriores", "No aplica"). */
  fija: z.boolean().default(false),
});
export type OpcionEditable = z.infer<typeof OpcionEditableSchema>;

const PreguntaBaseSchema = z.object({
  tipo: z.enum(TIPOS_PREGUNTA),
  enunciado: texto(REGLAS_CONTENIDO.maxEnunciado),
  ayuda: z.string().trim().max(REGLAS_CONTENIDO.maxEnunciado).nullable().default(null),
  /** `multiple_n`: cuántas debe marcar. */
  seleccionar: z.number().int().min(1).max(REGLAS_CONTENIDO.maxOpciones).nullable().default(null),
  /** `grupos`: los grupos y cuántas se marcan en cada uno. */
  grupos: z.array(GrupoPreguntaSchema).max(6).nullable().default(null),
  /** `false`: se guarda pero no cuenta en la nota (la revisa el responsable SST). Las abiertas nunca califican. */
  califica: z.boolean(),
  puntos: z.number().int().min(1).max(REGLAS_CONTENIDO.maxPuntos),
  opciones: z.array(OpcionEditableSchema).max(REGLAS_CONTENIDO.maxOpciones),
});

/** Pregunta nueva o editada (POST/PATCH del borrador). Valida la forma y la clave. */
export const PreguntaPayloadSchema = PreguntaBaseSchema.superRefine((p, ctx) => {
  for (const message of erroresPregunta(p)) ctx.addIssue({ code: 'custom', message });
});
export type PreguntaPayload = z.infer<typeof PreguntaPayloadSchema>;

/** Pregunta tal como la ve el panel (con la clave). */
export const PreguntaEditableSchema = PreguntaBaseSchema.extend({
  id: z.uuid(),
  orden: z.number().int(),
  opciones: z.array(OpcionEditableSchema.extend({ id: z.uuid() })),
});
export type PreguntaEditable = z.infer<typeof PreguntaEditableSchema>;

export const MoverPayloadSchema = z.object({ direccion: z.enum(DIRECCIONES) });
export type MoverPayload = z.infer<typeof MoverPayloadSchema>;

// ── Configuración y versiones ────────────────────────────────────────────────────────────────────────────────

export const ConfigEvaluacionSchema = z.object({
  /** Preguntas que salen en cada intento. */
  preguntasPorIntento: z.number().int().min(1).max(REGLAS_CONTENIDO.maxPreguntas),
  /** Puntos (o aciertos) para aprobar. */
  notaMinima: z.number().int().min(1).max(10_000),
  modoNota: z.enum(MODOS_NOTA),
  maxIntentos: z.number().int().min(1).max(20),
  /** `true`: las preguntas salen en su orden; `false`: al azar. */
  ordenFijo: z.boolean(),
});
export type ConfigEvaluacion = z.infer<typeof ConfigEvaluacionSchema>;

export const VersionResumenSchema = z.object({
  id: z.uuid(),
  version: z.number().int(),
  estado: z.enum(ESTADOS_VERSION),
  publicadoAt: z.string().nullable(),
});
export type VersionResumen = z.infer<typeof VersionResumenSchema>;

export const EvaluacionVersionAdminSchema = VersionResumenSchema.extend({
  config: ConfigEvaluacionSchema,
  preguntas: z.array(PreguntaEditableSchema),
});
export type EvaluacionVersionAdmin = z.infer<typeof EvaluacionVersionAdminSchema>;

/** Detalle de la evaluación de un curso en el gestor. */
export const EvaluacionContenidoSchema = z.object({
  curso: z.object({ id: z.uuid(), titulo: z.string() }),
  publicada: EvaluacionVersionAdminSchema.nullable(),
  borrador: EvaluacionVersionAdminSchema.nullable(),
  versiones: z.array(VersionResumenSchema),
  /** El admin puede editar (rol `sst`). */
  editable: z.boolean(),
});
export type EvaluacionContenido = z.infer<typeof EvaluacionContenidoSchema>;

/** Fila de la lista de evaluaciones (una por curso de la empresa). */
export const EvaluacionFilaSchema = z.object({
  cursoId: z.uuid(),
  titulo: z.string(),
  publicada: z.object({ version: z.number().int(), preguntas: z.number().int(), publicadoAt: z.string().nullable() }).nullable(),
  borrador: z.object({ version: z.number().int() }).nullable(),
});
export type EvaluacionFila = z.infer<typeof EvaluacionFilaSchema>;

export const EvaluacionesContenidoSchema = z.object({
  evaluaciones: z.array(EvaluacionFilaSchema),
  editable: z.boolean(),
});
export type EvaluacionesContenido = z.infer<typeof EvaluacionesContenidoSchema>;

/** Vista previa "como trabajador": sin claves (mismo contrato que el intento). */
export const VistaPreviaEvaluacionSchema = z.object({
  preguntas: z.array(PreguntaPublicaSchema),
  preguntasPorIntento: z.number().int(),
  ordenFijo: z.boolean(),
});
export type VistaPreviaEvaluacion = z.infer<typeof VistaPreviaEvaluacionSchema>;

/** Resumen de cambios del borrador frente a la publicada (confirmación de Publicar). */
export const ResumenCambiosSchema = z.object({
  version: z.number().int(),
  reemplaza: z.number().int().nullable(),
  agregadas: z.array(z.string()),
  quitadas: z.array(z.string()),
  modificadas: z.array(z.string()),
  /** "Nota mínima: 8 → 10". */
  configuracion: z.array(z.string()),
  /** Si hay errores no se puede publicar. */
  errores: z.array(z.string()),
});
export type ResumenCambios = z.infer<typeof ResumenCambiosSchema>;

// ── Videos (Cloudflare Stream) ───────────────────────────────────────────────────────────────────────────────

const StreamUidSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-f0-9]{32}$/, 'El Video ID de Stream tiene 32 caracteres (0-9 y a-f).');
const PorcentajeSchema = z.number().int().min(REGLAS_VIDEO.porcentajeMinimo.min).max(REGLAS_VIDEO.porcentajeMinimo.max);
const TituloVideoSchema = z.string().trim().min(1, 'Escribe el título.').max(200);

export const VideoAdminSchema = z.object({
  id: z.uuid(),
  titulo: z.string(),
  streamUid: z.string(),
  estado: z.enum(ESTADOS_VIDEO),
  duracionSeg: z.number().int().nullable(),
  miniaturaUrl: z.string().nullable(),
  porcentajeMinimo: z.number().int(),
  origen: z.enum(['subida', 'manual']),
  createdAt: z.string(),
  /** Módulos (cursos) que lo usan. */
  cursos: z.array(z.uuid()),
});
export type VideoAdmin = z.infer<typeof VideoAdminSchema>;

export const ModuloVideoSchema = z.object({
  cursoId: z.uuid(),
  titulo: z.string(),
  videoId: z.uuid().nullable(),
  /** Sin un video de Stream listo: el módulo usa el video de respaldo del curso (el panel lo advierte). */
  respaldo: z.boolean(),
});
export type ModuloVideo = z.infer<typeof ModuloVideoSchema>;

export const VideosContenidoSchema = z.object({
  /** `false`: faltan CF_ACCOUNT_ID / CF_STREAM_API_TOKEN ("Stream pendiente de configurar"; solo Video ID a mano). */
  streamConfigurado: z.boolean(),
  videos: z.array(VideoAdminSchema),
  modulos: z.array(ModuloVideoSchema),
  editable: z.boolean(),
});
export type VideosContenido = z.infer<typeof VideosContenidoSchema>;

export const SubidaVideoPayloadSchema = z.object({ titulo: TituloVideoSchema });
export type SubidaVideoPayload = z.infer<typeof SubidaVideoPayloadSchema>;

/** URL de un solo uso de Stream: el navegador le envía el archivo (multipart, campo `file`). */
export const SubidaVideoSchema = z.object({ uploadUrl: z.url(), video: VideoAdminSchema });
export type SubidaVideo = z.infer<typeof SubidaVideoSchema>;

/** Video ID pegado a mano. Sin Stream configurado la duración es obligatoria (no se puede consultar). */
export const VideoManualPayloadSchema = z.object({
  titulo: TituloVideoSchema,
  streamUid: StreamUidSchema,
  duracionSeg: z.number().int().min(1).max(36_000).nullable().default(null),
  porcentajeMinimo: PorcentajeSchema.default(REGLAS_VIDEO.porcentajeMinimo.defecto),
});
export type VideoManualPayload = z.infer<typeof VideoManualPayloadSchema>;

export const VideoCambiosSchema = z
  .object({ titulo: TituloVideoSchema.optional(), porcentajeMinimo: PorcentajeSchema.optional() })
  .refine((c) => c.titulo !== undefined || c.porcentajeMinimo !== undefined, 'Sin cambios.');
export type VideoCambios = z.infer<typeof VideoCambiosSchema>;

export const AsignarVideoPayloadSchema = z.object({ videoId: z.uuid().nullable() });
export type AsignarVideoPayload = z.infer<typeof AsignarVideoPayloadSchema>;

// ── Programas (por audiencia) ────────────────────────────────────────────────────────────────────────────────

export const ProgramaVersionAdminSchema = VersionResumenSchema.extend({
  nombre: z.string(),
  secciones: z.array(SeccionSchema),
  /** Formulario de asistencia de cada módulo que lo tiene (id de la actividad), con sus respuestas correctas. */
  formulariosAsistencia: z.record(z.string(), FormularioAsistencia),
});
export type ProgramaVersionAdmin = z.infer<typeof ProgramaVersionAdminSchema>;

/** Formato que se puede activar (agregar) en el borrador: uno que ya existió en algún programa de la empresa. */
export const FormatoCatalogoSchema = z.object({
  /** Actividad de la que se copia (de cualquier versión). */
  origenId: z.uuid(),
  titulo: z.string(),
  codigo: z.string().nullable(),
  /** Se diligencia en la app (formato digital) o se descarga. */
  digital: z.boolean(),
});
export type FormatoCatalogo = z.infer<typeof FormatoCatalogoSchema>;

export const RequisitoCatalogoSchema = z.object({ requisito: z.enum(ACTIVIDADES_DOCUMENTO), titulo: z.string() });
export type RequisitoCatalogo = z.infer<typeof RequisitoCatalogoSchema>;

/** Curso que puede recorrer un módulo: su video y su evaluación publicada. */
export const CursoOpcionSchema = z.object({
  id: z.uuid(),
  titulo: z.string(),
  /** Duración conocida: hay un video que medir. */
  videoListo: z.boolean(),
  videoTitulo: z.string().nullable(),
  /** Sin un video de Stream listo: usa el video de respaldo del curso (el editor lo advierte). */
  videoRespaldo: z.boolean(),
  /** Versión publicada de su evaluación (`null`: sin evaluación publicada). */
  evaluacionVersion: z.number().int().nullable(),
  /** Preguntas activas de esa versión (0 si no hay versión publicada): sin ellas no se publica el programa. */
  evaluacionPreguntas: z.number().int().min(0),
});
export type CursoOpcion = z.infer<typeof CursoOpcionSchema>;

/** Campos de un formato digital con su texto de ayuda (lo único editable del formato en esta fase). */
export const FormatoAyudasSchema = z.object({
  formatoId: z.uuid(),
  codigo: z.string(),
  titulo: z.string(),
  campos: z.array(z.object({ campoId: z.string(), seccion: z.string(), etiqueta: z.string(), ayuda: z.string().nullable() })),
});
export type FormatoAyudas = z.infer<typeof FormatoAyudasSchema>;

/** `POST /api/admin/contenido/programas/induccion/asignar`: cuántas personas se inscribieron (las que ya la tenían no cuentan). */
export const AsignacionMasivaSchema = z.object({ programaId: z.uuid(), version: z.number().int(), asignadas: z.number().int().min(0) });
export type AsignacionMasiva = z.infer<typeof AsignacionMasivaSchema>;
/** POST `{}` (solo `sst`): inscribe a las personas vigentes en la inducción publicada (`AsignacionMasiva`). */
export const rutaAsignarPrograma = (audiencia: string) => `/api/admin/contenido/programas/${encodeURIComponent(audiencia)}/asignar`;

export const ProgramaContenidoSchema = z.object({
  audiencia: z.enum(AUDIENCIAS),
  publicada: ProgramaVersionAdminSchema.nullable(),
  borrador: ProgramaVersionAdminSchema.nullable(),
  versiones: z.array(VersionResumenSchema),
  /** Formatos que no están en el borrador y se pueden activar. */
  formatosDisponibles: z.array(FormatoCatalogoSchema),
  /** Requisitos del catálogo que no están en el borrador (solo contratistas). */
  requisitosDisponibles: z.array(RequisitoCatalogoSchema),
  cursos: z.array(CursoOpcionSchema),
  /** Formatos digitales del programa (borrador o publicada) con sus textos de ayuda. */
  formatos: z.array(FormatoAyudasSchema),
  editable: z.boolean(),
});
export type ProgramaContenido = z.infer<typeof ProgramaContenidoSchema>;

export const ProgramaFilaSchema = z.object({
  audiencia: z.enum(AUDIENCIAS),
  nombre: z.string(),
  publicada: z.object({ version: z.number().int(), actividades: z.number().int(), publicadoAt: z.string().nullable() }).nullable(),
  borrador: z.object({ version: z.number().int() }).nullable(),
});
export type ProgramaFila = z.infer<typeof ProgramaFilaSchema>;

export const ProgramasContenidoSchema = z.object({ programas: z.array(ProgramaFilaSchema), editable: z.boolean() });
export type ProgramasContenido = z.infer<typeof ProgramasContenidoSchema>;

export const DocumentoCambiosSchema = z.object({
  vigenciaDias: z.number().int().min(1).max(REGLAS_REQUISITO.maxVigenciaDias).nullable(),
  permiteNoPosee: z.boolean(),
  /** Solo el esquema de vacunación: vacunas exigidas y dosis de cada una. */
  dosis: z
    .partialRecord(z.enum(VACUNAS), z.number().int().min(1).max(REGLAS_REQUISITO.maxDosis))
    .refine((d) => Object.keys(d).length > 0, 'Elige al menos una vacuna.')
    .nullable(),
});
export type DocumentoCambios = z.infer<typeof DocumentoCambiosSchema>;

/** Cambios de una actividad del borrador (estado completo de lo editable). */
export const ActividadCambiosSchema = z.object({
  titulo: z.string().trim().min(1, 'Escribe el título.').max(200),
  descripcion: z.string().trim().max(600).nullable(),
  obligatoria: z.boolean(),
  /** Solo módulos: el curso (su video y su evaluación) y los pasos. */
  modulo: z.object({ cursoId: z.uuid(), evaluacion: z.boolean(), peligros: z.boolean() }).optional(),
  /** Solo requisitos de documentos (contratistas). */
  documento: DocumentoCambiosSchema.optional(),
});
export type ActividadCambios = z.infer<typeof ActividadCambiosSchema>;

export const AgregarActividadPayloadSchema = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('formato'), seccionId: z.uuid(), origenId: z.uuid() }),
  z.object({ tipo: z.literal('documento'), seccionId: z.uuid(), requisito: z.enum(ACTIVIDADES_DOCUMENTO) }),
]);
export type AgregarActividadPayload = z.infer<typeof AgregarActividadPayloadSchema>;

export const AyudasFormatoPayloadSchema = z.object({
  ayudas: z
    .array(z.object({ campoId: z.string().regex(/^[a-z][a-z0-9_]{0,59}$/), ayuda: z.string().trim().max(500) }))
    .min(1)
    .max(300),
});
export type AyudasFormatoPayload = z.infer<typeof AyudasFormatoPayloadSchema>;
