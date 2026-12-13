/** Sección "Respuestas de evaluaciones" de la ficha de la persona (solo rol sst). */
export interface RespuestasEvaluacionTexts {
  readonly title: string;
  readonly intro: string;
  readonly ver: string;
  readonly cargando: string;
  readonly vacio: string;
  /** "Intento {n}". */
  readonly intento: string;
  /** "Versión {n}". */
  readonly version: string;
  /** "{puntaje} de {total}". */
  readonly puntaje: string;
  readonly aprobado: string;
  readonly reprobado: string;
  readonly archivado: string;
  readonly sinDetalle: string;
  readonly acerto: string;
  readonly fallo: string;
  readonly sinCalificar: string;
  readonly elegida: string;
  readonly correcta: string;
  readonly sinRespuesta: string;
  readonly textoEscrito: string;
  readonly networkError: string;
}
