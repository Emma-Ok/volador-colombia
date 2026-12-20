import type { ModoNota, TipoPregunta } from '@volador/shared/reglas';

/** Intento cerrado de una persona (abiertos no: aún no tienen puntaje). */
export interface IntentoGuardado {
  readonly id: string;
  readonly cursoId: string;
  readonly cursoTitulo: string;
  readonly versionEvaluacion: number;
  /** Modo de nota de esa versión (`aciertos`: cada pregunta vale 1). */
  readonly modoNota: ModoNota;
  /** Las preguntas que se le mostraron, en ese orden. */
  readonly preguntasIds: readonly string[];
  readonly iniciadoAt: string;
  readonly finalizadoAt: string;
  readonly puntaje: number;
  readonly total: number;
  readonly aprobado: boolean;
  readonly archivado: boolean;
}

/** Fila de `respuestas` tal como se guardó al calificar. */
export interface RespuestaGuardada {
  readonly intentoId: string;
  readonly preguntaId: string;
  /** Opción única (también va en `opcionIds`, salvo en las filas anteriores a 0009). */
  readonly opcionId: string | null;
  readonly opcionIds: readonly string[];
  readonly texto: string | null;
  /** `grupos`: en qué grupo puso cada opción (`null` en las demás o en filas viejas). */
  readonly grupos: Readonly<Record<string, readonly string[]>> | null;
  /** `null` si la pregunta no se califica (o la fila es anterior a 0009). */
  readonly correcta: boolean | null;
}

/** Pregunta con sus opciones, de la versión en que se respondió (filas inmutables una vez publicadas). */
export interface PreguntaGuardada {
  readonly id: string;
  readonly tipo: TipoPregunta;
  readonly enunciado: string;
  readonly califica: boolean;
  /** Puntos que vale (modo `puntaje`). */
  readonly puntos: number;
  /** `grupos`: sus grupos en orden (id y título). */
  readonly grupos: readonly { readonly id: string; readonly titulo: string }[] | null;
  readonly opciones: readonly {
    readonly id: string;
    readonly texto: string;
    readonly esCorrecta: boolean;
    /** `grupos`: id del grupo de la opción. */
    readonly grupo: string | null;
  }[];
}

export interface RespuestasEvaluacionPersona {
  readonly intentos: readonly IntentoGuardado[];
  readonly respuestas: readonly RespuestaGuardada[];
  readonly preguntas: readonly PreguntaGuardada[];
}

/** Solo lectura del historial de evaluaciones de una persona (todos los ciclos, archivados incluidos). */
export interface RespuestasEvaluacionRepository {
  dePersona(trabajadorId: string): Promise<RespuestasEvaluacionPersona>;
}
