import type { EstadoVersion, GrupoPregunta, ModoNota, TipoPregunta } from '@volador/shared';

/** Configuración de una versión de la evaluación de un curso (0016). */
export interface ConfigEvaluacion {
  /** Preguntas que se eligen (al azar u en orden) en cada intento. */
  readonly preguntasPorIntento: number;
  /** Puntos (o aciertos, según `modoNota`) necesarios para aprobar. */
  readonly notaMinima: number;
  readonly modoNota: ModoNota;
  /** Intentos (no archivados) antes de tener que volver a ver el video. */
  readonly maxIntentos: number;
  /** Las preguntas salen en su `orden` (no al azar). */
  readonly ordenFijo: boolean;
}

/** Versión de la evaluación de un curso: borrador → publicado → archivado (una publicada por curso). */
export interface EvaluacionVersion extends ConfigEvaluacion {
  readonly id: string;
  readonly cursoId: string;
  readonly version: number;
  readonly estado: EstadoVersion;
  /** Versión de la que se copió el borrador. */
  readonly basadaEn: string | null;
  readonly publicadoAt: string | null;
  readonly publicadoPor: string | null;
  readonly updatedAt: string;
}

export interface OpcionPregunta {
  readonly id: string;
  readonly texto: string;
  readonly esCorrecta: boolean;
  /** `grupos`: id del grupo al que pertenece (sale en la vista pública para mostrarla dentro de su grupo). */
  readonly grupo?: string | null;
  /** Queda al final aunque se barajen las demás ("Todas las anteriores", "No aplica"). */
  readonly fija?: boolean;
}

/** Pregunta con sus opciones (incluye `esCorrecta`: NUNCA sale del backend). Opciones en su `orden`. */
export interface PreguntaConOpciones {
  readonly id: string;
  readonly enunciado: string;
  readonly opciones: readonly OpcionPregunta[];
  /** Por defecto `unica` (preguntas anteriores a 0009). */
  readonly tipo?: TipoPregunta;
  readonly ayuda?: string | null;
  readonly seleccionar?: number | null;
  readonly grupos?: readonly GrupoPregunta[] | null;
  /** Por defecto `true`; `false` = se guarda pero la revisa el responsable SST. */
  readonly califica?: boolean;
  /** Puntos que vale la pregunta (0013; por defecto 1 = cuenta respuestas correctas). */
  readonly puntos?: number;
}

export interface Intento {
  readonly id: string;
  readonly trabajadorId: string;
  readonly cursoId: string;
  /** Versión de la evaluación con la que se presentó (sus preguntas, nota mínima e intentos). */
  readonly versionId: string;
  /** Preguntas del intento en el orden en que se muestran. */
  readonly preguntasIds: readonly string[];
  readonly iniciadoAt: string;
  /** `null` = intento abierto. */
  readonly finalizadoAt: string | null;
  readonly puntaje: number | null;
  readonly total: number | null;
  readonly aprobado: boolean | null;
  readonly archivado: boolean;
}

/** Respuesta validada contra su pregunta (forma normalizada para guardar y calificar). */
export interface RespuestaElegida {
  readonly preguntaId: string;
  /** Opciones marcadas (en `grupos`, todas las de los grupos). Vacío en `abierta`. */
  readonly opcionIds: readonly string[];
  /** `grupos`: opciones por grupo. */
  readonly grupos: Readonly<Record<string, readonly string[]>> | null;
  /** `abierta`: el texto. */
  readonly texto: string | null;
}

export interface RespuestaCalificada extends RespuestaElegida {
  /** `null` = no se califica sola (revisión del responsable SST). */
  readonly correcta: boolean | null;
}

/** Respuesta a una pregunta sin calificación automática, para la revisión del responsable SST. */
export interface RespuestaParaRevision {
  readonly preguntaId: string;
  readonly enunciado: string;
  readonly orden: number | null;
  readonly texto: string | null;
  /** Textos de las opciones marcadas. */
  readonly opciones: readonly string[];
  readonly respondidaAt: string;
}

export interface CierreIntento {
  readonly respuestas: readonly RespuestaCalificada[];
  readonly puntaje: number;
  readonly total: number;
  readonly aprobado: boolean;
  readonly finalizadoAt: string;
}

export interface EvaluacionRepository {
  /** Preguntas activas de una versión de la evaluación, con sus opciones, en su `orden`. */
  listPreguntasActivas(versionId: string): Promise<readonly PreguntaConOpciones[]>;
  findVersion(versionId: string): Promise<EvaluacionVersion | null>;
  /** La versión publicada de la evaluación del curso (`null` si no tiene). */
  findVersionPublicada(cursoId: string): Promise<EvaluacionVersion | null>;
  /** Versión asignada al trabajador en ese curso (`null` si aún no empezó). */
  findAsignacion(trabajadorId: string, cursoId: string): Promise<string | null>;
  /** Asigna la versión si no tenía una (idempotente) y devuelve la que quedó. */
  asignar(trabajadorId: string, cursoId: string, versionId: string): Promise<string>;
  /** Preguntas por id (aunque se hayan desactivado después de abrir el intento), en cualquier orden. */
  findPreguntas(ids: readonly string[]): Promise<readonly PreguntaConOpciones[]>;
  /** Todos los intentos (también los archivados), del más antiguo al más reciente (detalle del admin). */
  listIntentos(trabajadorId: string, cursoId: string): Promise<readonly Intento[]>;
  /** Intentos no archivados del trabajador en el curso, del más antiguo al más reciente. */
  listIntentosVigentes(trabajadorId: string, cursoId: string): Promise<readonly Intento[]>;
  findIntento(id: string): Promise<Intento | null>;
  /** Abre un intento. `null` si ya había uno abierto (índice único `intentos_uno_abierto_idx`). */
  crearIntento(input: {
    trabajadorId: string;
    cursoId: string;
    versionId: string;
    preguntasIds: readonly string[];
  }): Promise<Intento | null>;
  /**
   * Guarda las respuestas y cierra el intento, todo o nada: si falla, se puede volver a enviar. `false` si ya estaba
   * cerrado o lo cerró a la vez otra petición. Las respuestas de un intento que quedó a medias se reemplazan.
   */
  cerrarIntento(intentoId: string, cierre: CierreIntento): Promise<boolean>;
  /** Archiva los intentos vigentes (al agotarlos): dejan de contar para el límite. */
  archivarIntentos(trabajadorId: string, cursoId: string): Promise<void>;
  /**
   * Respuestas sin calificación automática (abiertas y las de `califica = false`) del último intento cerrado del
   * trabajador en el curso, para la revisión del responsable SST.
   */
  listRespuestasParaRevision(trabajadorId: string, cursoId: string): Promise<RespuestaParaRevision[]>;
}
