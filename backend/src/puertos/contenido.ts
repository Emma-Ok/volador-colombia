import type { Audiencia, EsquemaFormato, EstadoVersion, EstadoVideo, FormularioAsistencia, PreguntaPayload } from '@volador/shared';
import type { ConfigEvaluacion, EvaluacionVersion } from './evaluacion.ts';

/** Actividad de cualquier versión de un programa de la empresa (catálogo del editor de programas). */
export interface ActividadCatalogo {
  readonly id: string;
  readonly clave: string;
  readonly audiencia: Audiencia;
  readonly programaVersion: number;
  readonly tipo: 'formato' | 'documento';
  readonly titulo: string;
  readonly codigo: string | null;
  readonly descripcion: string | null;
  /** `config` tal cual está en la base (jsonb, snake_case): se copia al activar. */
  readonly config: Readonly<Record<string, unknown>>;
  readonly formatoId: string | null;
}

export interface EdicionActividad {
  readonly titulo: string;
  readonly descripcion: string | null;
  readonly obligatoria: boolean;
  /** jsonb completo (snake_case); `undefined` conserva el actual. */
  readonly config?: Readonly<Record<string, unknown>>;
  readonly cursoId?: string;
}

export interface NuevaActividad {
  readonly seccionId: string;
  readonly tipo: 'formato' | 'documento';
  readonly titulo: string;
  readonly codigo: string | null;
  readonly descripcion: string | null;
  readonly config: Readonly<Record<string, unknown>>;
  readonly formatoId: string | null;
  /** Identidad de la actividad en otras versiones (el avance sigue contando); `null` = nueva. */
  readonly clave: string | null;
}

/** Video de Cloudflare Stream registrado en el gestor (0018). */
export interface VideoRegistro {
  readonly id: string;
  readonly empresaId: string;
  readonly titulo: string;
  readonly streamUid: string;
  readonly estado: EstadoVideo;
  readonly duracionSeg: number | null;
  readonly miniaturaUrl: string | null;
  readonly porcentajeMinimo: number;
  readonly origen: 'subida' | 'manual';
  readonly createdAt: string;
}

export interface VideosRepository {
  listar(empresaId: string): Promise<readonly VideoRegistro[]>;
  find(id: string, empresaId: string): Promise<VideoRegistro | null>;
  /** `'duplicado'` si la empresa ya tiene ese Video ID. */
  crear(video: Omit<VideoRegistro, 'id' | 'createdAt'> & { readonly creadoPor: string }): Promise<VideoRegistro | 'duplicado'>;
  actualizar(
    id: string,
    cambios: Partial<Pick<VideoRegistro, 'titulo' | 'estado' | 'duracionSeg' | 'miniaturaUrl' | 'porcentajeMinimo'>>,
  ): Promise<VideoRegistro>;
  /** Asigna (o quita con `null`) el video del módulo (curso). */
  asignarACurso(cursoId: string, videoId: string | null): Promise<void>;
}

/** Resumen de una versión del programa (lista de versiones del gestor de contenido). */
export interface VersionPrograma {
  readonly id: string;
  readonly version: number;
  readonly estado: EstadoVersion;
  readonly nombre: string;
  readonly publicadoAt: string | null;
  readonly updatedAt: string;
}

/**
 * Versionado del contenido (0016–0017): crear, publicar y descartar borradores son funciones SQL atómicas (solo la
 * service role las ejecuta). La validación previa a publicar es del servicio.
 */
export interface ContenidoRepository {
  /** Borrador de la evaluación del curso: el existente o una copia de la publicada (idempotente). */
  borradorEvaluacion(cursoId: string, adminId: string): Promise<string>;
  /** `false` si la versión ya no es un borrador (otro admin la publicó o la descartó). */
  publicarEvaluacion(versionId: string, adminId: string): Promise<boolean>;
  descartarEvaluacion(versionId: string): Promise<boolean>;
  listVersionesEvaluacion(cursoId: string): Promise<readonly EvaluacionVersion[]>;
  /** Borrador del programa de la empresa y audiencia: el existente o una copia de la publicada (idempotente). */
  borradorPrograma(empresaId: string, audiencia: Audiencia, adminId: string): Promise<string>;
  publicarPrograma(programaId: string, adminId: string): Promise<boolean>;
  descartarPrograma(programaId: string): Promise<boolean>;
  listVersionesPrograma(empresaId: string, audiencia: Audiencia): Promise<readonly VersionPrograma[]>;
  // Edición del borrador de una evaluación (el servicio verifica antes que la versión sea un borrador).
  // ── Programas (0019): todo exige que la actividad o la sección sean de un borrador ───────────────────────
  /** Formatos y documentos de todas las versiones de los programas de la empresa (catálogo para activarlos). */
  catalogoActividades(empresaId: string): Promise<readonly ActividadCatalogo[]>;
  /** Textos, obligatoria y (si vienen) `config` en jsonb y curso. `false` si ya no es un borrador. */
  editarActividad(actividadId: string, datos: EdicionActividad): Promise<boolean>;
  /** Formulario de asistencia del módulo (0034); `null` lo quita. `false` si ya no es un borrador. */
  guardarFormularioAsistencia(actividadId: string, formulario: FormularioAsistencia | null): Promise<boolean>;
  moverActividad(actividadId: string, direccion: -1 | 1): Promise<'ok' | 'extremo' | 'no_borrador'>;
  /** Al final de la sección. `duplicada`: esa clave ya está en el borrador. */
  agregarActividad(datos: NuevaActividad): Promise<{ readonly id: string } | 'no_borrador' | 'duplicada'>;
  /** `dependida`: otra actividad depende de ella. */
  quitarActividad(actividadId: string): Promise<'ok' | 'no_borrador' | 'dependida'>;
  /** Reemplaza el esquema de un formato existente (solo cambian los textos de ayuda). */
  guardarEsquemaFormato(formatoId: string, empresaId: string, esquema: EsquemaFormato): Promise<void>;
  /** Cambia la configuración; `false` si la versión ya no es un borrador. */
  actualizarConfigEvaluacion(versionId: string, config: ConfigEvaluacion): Promise<boolean>;
  /**
   * Agrega la pregunta (con sus opciones) al final de la versión y devuelve su id; `null` si la versión ya no es un
   * borrador. Las escrituras de preguntas son atómicas y bloquean la versión (funciones `contenido_*`, 0023).
   */
  crearPregunta(versionId: string, cursoId: string, pregunta: PreguntaPayload): Promise<string | null>;
  /** Reemplaza la pregunta y sus opciones (las opciones reciben ids nuevos); `false` si ya no es un borrador. */
  reemplazarPregunta(versionId: string, cursoId: string, preguntaId: string, pregunta: PreguntaPayload): Promise<boolean>;
  /** `false` si la versión ya no es un borrador. */
  eliminarPregunta(versionId: string, preguntaId: string): Promise<boolean>;
  /** Versión a la que pertenece la pregunta (`null` si no existe). */
  findVersionDePregunta(preguntaId: string): Promise<string | null>;
  /** Deja las preguntas de la versión en ese orden (1, 2, 3…); `false` si ya no es un borrador. */
  ordenarPreguntas(versionId: string, preguntaIds: readonly string[]): Promise<boolean>;
}
