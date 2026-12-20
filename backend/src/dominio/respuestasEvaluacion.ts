/**
 * Arma el historial de respuestas de una persona (panel, solo lectura). Puro: recibe las filas guardadas y no
 * consulta nada. Los textos salen de las preguntas del intento (versión fijada), nunca de la publicada hoy.
 */
import type { IntentoEvaluacionDetalle, RespuestaPregunta, RespuestasPersona } from '@volador/shared';
import { totalesDelIntento, tituloDeGrupo } from '@volador/shared/evaluaciones/calificar';
import type { IntentoGuardado, PreguntaGuardada, RespuestaGuardada, RespuestasEvaluacionPersona } from '../puertos/respuestasEvaluacion.ts';

/** Número de cada intento dentro de su módulo (1 = el primero), por fecha de inicio. */
export function numerosDeIntento(intentos: readonly IntentoGuardado[]): ReadonlyMap<string, number> {
  const numeros = new Map<string, number>();
  const porModulo = new Map<string, number>();
  const ordenados = [...intentos].sort((a, b) => Date.parse(a.iniciadoAt) - Date.parse(b.iniciadoAt) || a.id.localeCompare(b.id));
  for (const intento of ordenados) {
    const n = (porModulo.get(intento.cursoId) ?? 0) + 1;
    porModulo.set(intento.cursoId, n);
    numeros.set(intento.id, n);
  }
  return numeros;
}

function elegidas(r: RespuestaGuardada | undefined): string[] {
  if (!r) return [];
  if (r.opcionIds.length > 0) return [...r.opcionIds];
  return r.opcionId ? [r.opcionId] : [];
}

/** El resultado guardado; para filas viejas sin él, solo una opción única se puede deducir. */
function acierto(pregunta: PreguntaGuardada, r: RespuestaGuardada | undefined, ids: readonly string[]): boolean | null {
  if (r?.correcta !== null && r?.correcta !== undefined) return r.correcta;
  if (!r || !pregunta.califica || pregunta.tipo !== 'unica' || ids.length !== 1) return null;
  return pregunta.opciones.find((o) => o.id === ids[0])?.esCorrecta ?? null;
}

/** `grupos`: título visible de cada grupo de la pregunta (el suyo o «Grupo N»). */
function titulosDeGrupos(pregunta: PreguntaGuardada): ReadonlyMap<string, string> {
  return new Map((pregunta.grupos ?? []).map((g, i) => [g.id, tituloDeGrupo(g.titulo, i)]));
}

/** `grupos`: opcionId → título del grupo en que la persona la puso. */
function elegidasEnGrupo(titulos: ReadonlyMap<string, string>, r: RespuestaGuardada | undefined): Record<string, string> | undefined {
  if (!r?.grupos) return undefined;
  return Object.fromEntries(Object.entries(r.grupos).flatMap(([g, ids]) => ids.map((id) => [id, titulos.get(g) ?? g])));
}

function respuestaPregunta(pregunta: PreguntaGuardada, orden: number, r: RespuestaGuardada | undefined): RespuestaPregunta {
  const ids = elegidas(r);
  const titulos = titulosDeGrupos(pregunta);
  const enGrupo = pregunta.tipo === 'grupos' ? elegidasEnGrupo(titulos, r) : undefined;
  return {
    preguntaId: pregunta.id,
    orden,
    tipo: pregunta.tipo,
    enunciado: pregunta.enunciado,
    opciones: pregunta.opciones.map((o) => ({
      id: o.id,
      texto: o.texto,
      correcta: o.esCorrecta,
      ...(pregunta.tipo === 'grupos' ? { grupo: o.grupo ? (titulos.get(o.grupo) ?? o.grupo) : null } : {}),
    })),
    ...(enGrupo ? { elegidasEnGrupo: enGrupo } : {}),
    opcionElegidaId: ids.length === 1 ? (ids[0] ?? null) : null,
    opcionesElegidasIds: ids,
    texto: r?.texto ?? null,
    acerto: acierto(pregunta, r, ids),
  };
}

/**
 * Preguntas que no se califican solas y quedaron fuera del total guardado (intentos con la regla del denominador:
 * «8 de 10, 2 para revisar»). `null` si no hay ninguna o si el intento es anterior a la regla (su total las incluye).
 */
export function paraRevisarDe(intento: IntentoGuardado, preguntas: readonly PreguntaGuardada[]): number | null {
  const sinCalificar = preguntas.filter((p) => !p.califica || p.tipo === 'abierta');
  if (sinCalificar.length === 0) return null;
  const { total, calificable } = totalesDelIntento(
    preguntas.map((p) => ({ puntos: intento.modoNota === 'aciertos' ? 1 : p.puntos, califica: p.califica && p.tipo !== 'abierta' })),
  );
  return total !== calificable && intento.total === calificable ? sinCalificar.length : null;
}

export function armarRespuestasPersona(personaId: string, datos: RespuestasEvaluacionPersona): RespuestasPersona {
  const preguntas = new Map(datos.preguntas.map((p) => [p.id, p]));
  const respuestasPorIntento = new Map<string, Map<string, RespuestaGuardada>>();
  for (const r of datos.respuestas) {
    const delIntento = respuestasPorIntento.get(r.intentoId) ?? new Map<string, RespuestaGuardada>();
    delIntento.set(r.preguntaId, r);
    respuestasPorIntento.set(r.intentoId, delIntento);
  }
  const numeros = numerosDeIntento(datos.intentos);
  const intentos = datos.intentos.map((intento): IntentoEvaluacionDetalle => {
    const delIntento = respuestasPorIntento.get(intento.id);
    const delIntentoPreguntas = intento.preguntasIds.flatMap((id) => preguntas.get(id) ?? []);
    const respuestas = delIntento
      ? intento.preguntasIds.flatMap((id, i) => {
          const pregunta = preguntas.get(id);
          return pregunta ? [respuestaPregunta(pregunta, i + 1, delIntento.get(id))] : [];
        })
      : [];
    return {
      intentoId: intento.id,
      moduloId: intento.cursoId,
      moduloTitulo: intento.cursoTitulo,
      versionEvaluacion: intento.versionEvaluacion,
      numeroIntento: numeros.get(intento.id) ?? 1,
      fecha: intento.finalizadoAt,
      puntaje: intento.puntaje,
      total: intento.total,
      paraRevisar: paraRevisarDe(intento, delIntentoPreguntas),
      aprobado: intento.aprobado,
      archivado: intento.archivado,
      conDetalle: delIntento !== undefined,
      respuestas,
    };
  });
  intentos.sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
  return { personaId, intentos };
}
