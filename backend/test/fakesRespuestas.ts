import type { EvaluacionVersion, Intento, PreguntaConOpciones, RespuestaCalificada } from '../src/puertos/evaluacion.ts';
import type { RespuestasEvaluacionRepository } from '../src/puertos/respuestasEvaluacion.ts';

/** Doble en memoria de `RespuestasEvaluacionRepository` sobre los intentos, respuestas y preguntas del fake. */
export function crearRespuestasEvaluacionEnMemoria(fuentes: {
  readonly intentos: readonly Intento[];
  readonly respuestas: readonly (RespuestaCalificada & { intentoId: string })[];
  readonly versiones: readonly EvaluacionVersion[];
  readonly preguntasDe: ReadonlyMap<string, readonly PreguntaConOpciones[]>;
  readonly tituloDe: (cursoId: string) => string;
}): RespuestasEvaluacionRepository {
  return {
    async dePersona(trabajadorId) {
      const intentos = fuentes.intentos.filter((i) => i.trabajadorId === trabajadorId && i.finalizadoAt !== null);
      const ids = new Set(intentos.map((i) => i.id));
      const preguntas = new Map<string, PreguntaConOpciones>();
      for (const i of intentos) for (const p of fuentes.preguntasDe.get(i.versionId) ?? []) preguntas.set(p.id, p);
      return {
        intentos: intentos.map((i) => ({
          id: i.id,
          cursoId: i.cursoId,
          cursoTitulo: fuentes.tituloDe(i.cursoId),
          versionEvaluacion: fuentes.versiones.find((v) => v.id === i.versionId)?.version ?? 1,
          modoNota: fuentes.versiones.find((v) => v.id === i.versionId)?.modoNota ?? 'puntaje',
          preguntasIds: i.preguntasIds,
          iniciadoAt: i.iniciadoAt,
          finalizadoAt: i.finalizadoAt ?? '',
          puntaje: i.puntaje ?? 0,
          total: i.total ?? 0,
          aprobado: i.aprobado ?? false,
          archivado: i.archivado,
        })),
        respuestas: fuentes.respuestas
          .filter((r) => ids.has(r.intentoId))
          .map((r) => ({
            intentoId: r.intentoId,
            preguntaId: r.preguntaId,
            opcionId: r.opcionIds.length === 1 && !r.grupos ? (r.opcionIds[0] ?? null) : null,
            opcionIds: r.opcionIds,
            texto: r.texto,
            grupos: r.grupos,
            correcta: r.correcta,
          })),
        preguntas: [...preguntas.values()].map((p) => ({
          id: p.id,
          tipo: p.tipo ?? 'unica',
          enunciado: p.enunciado,
          califica: p.califica ?? true,
          puntos: p.puntos ?? 1,
          grupos: p.grupos?.map((g) => ({ id: g.id, titulo: g.titulo })) ?? null,
          opciones: p.opciones.map((o) => ({ id: o.id, texto: o.texto, esCorrecta: o.esCorrecta, grupo: o.grupo ?? null })),
        })),
      };
    },
  };
}
