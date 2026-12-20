import type { PreguntaPublica, RespuestaPayload } from '@volador/shared';
import { opcionesEnSuGrupo, tituloDeGrupo } from '@volador/shared/evaluaciones/calificar';
import { MAX_RESPUESTA_ABIERTA, gruposCompletos, seleccionCompleta, textoAbiertoCompleto } from '@volador/shared/reglas';

/**
 * Respuestas de la evaluación en el navegador, según el tipo de pregunta (funciones puras). Solo se guarda lo
 * que marcó o escribió el trabajador: el servidor valida y califica.
 */
export interface RespuestaUi {
  /** unica, multiple_exacta, multiple_n. */
  readonly opcionIds?: readonly string[];
  /** grupos: grupoId → opciones. */
  readonly grupos?: Readonly<Record<string, readonly string[]>>;
  /** abierta. */
  readonly texto?: string;
}

const sin = (ids: readonly string[], id: string) => ids.filter((x) => x !== id);

/**
 * Opciones de un grupo. Si la pregunta no trae el grupo de cada opción (respuesta de un servidor anterior), todas:
 * el servidor igual rechaza una opción puesta en un grupo ajeno.
 */
export function opcionesDelGrupo(pregunta: PreguntaPublica, grupoId: string): PreguntaPublica['opciones'] {
  if (!pregunta.opciones.some((o) => o.grupo !== undefined)) return pregunta.opciones;
  return pregunta.opciones.filter((o) => o.grupo === grupoId);
}

/** ¿Cada opción elegida está en su grupo? (Siempre sí si la pregunta no trae los grupos de las opciones.) */
function enSusGrupos(pregunta: PreguntaPublica, grupos: Readonly<Record<string, readonly string[]>>): boolean {
  if (!pregunta.opciones.some((o) => o.grupo !== undefined)) return true;
  const grupoDe = new Map(pregunta.opciones.map((o) => [o.id, o.grupo]));
  return opcionesEnSuGrupo(grupos, (id) => grupoDe.get(id));
}

/** Marca o desmarca una opción (en `grupos`, dentro de `grupoId`), respetando cuántas se pueden elegir. */
export function alternar(pregunta: PreguntaPublica, actual: RespuestaUi | undefined, opcionId: string, grupoId?: string): RespuestaUi {
  const ids = actual?.opcionIds ?? [];
  switch (pregunta.tipo) {
    case 'unica':
      return { opcionIds: [opcionId] };
    case 'multiple_exacta':
      return { opcionIds: ids.includes(opcionId) ? sin(ids, opcionId) : [...ids, opcionId] };
    case 'multiple_n':
      return { opcionIds: alternarElegirN(ids, opcionId, pregunta.seleccionar ?? 1) };
    case 'grupos':
      return alternarEnGrupo(pregunta, actual, opcionId, grupoId);
    case 'abierta':
      return actual ?? {};
  }
}

/** Elegir N: desmarca si estaba; si ya hay N, no agrega (hay que desmarcar otra primero). */
function alternarElegirN(ids: readonly string[], opcionId: string, n: number): readonly string[] {
  if (ids.includes(opcionId)) return sin(ids, opcionId);
  return ids.length >= n ? ids : [...ids, opcionId];
}

/** El grupo `grupoId` si la opción es suya (`undefined` si no existe o la opción es de otro grupo). */
function grupoDeLaOpcion(pregunta: PreguntaPublica, opcionId: string, grupoId: string | undefined) {
  const grupo = pregunta.grupos?.find((g) => g.id === grupoId);
  return grupo && opcionesDelGrupo(pregunta, grupo.id).some((o) => o.id === opcionId) ? grupo : undefined;
}

/** Grupos: una opción va en un solo grupo (se quita de los demás); el grupo conserva las últimas que admite. */
function alternarEnGrupo(pregunta: PreguntaPublica, actual: RespuestaUi | undefined, opcionId: string, grupoId?: string): RespuestaUi {
  const grupo = grupoDeLaOpcion(pregunta, opcionId, grupoId);
  if (!grupo) return actual ?? {};
  const previos = actual?.grupos ?? {};
  const grupos: Record<string, readonly string[]> = {};
  for (const g of pregunta.grupos ?? []) grupos[g.id] = sin(previos[g.id] ?? [], opcionId);
  const propias = previos[grupo.id] ?? [];
  if (propias.includes(opcionId)) return { grupos };
  grupos[grupo.id] = grupo.seleccionar === 1 ? [opcionId] : [...sin(propias, opcionId), opcionId].slice(-grupo.seleccionar);
  return { grupos };
}

/** ¿La respuesta está lista para enviarse? */
export function respuestaCompleta(pregunta: PreguntaPublica, r: RespuestaUi | undefined): boolean {
  if (!r) return false;
  const ids = r.opcionIds ?? [];
  switch (pregunta.tipo) {
    case 'unica':
    case 'multiple_exacta':
    case 'multiple_n':
      return seleccionCompleta(pregunta.tipo, ids.length, pregunta.seleccionar);
    case 'grupos':
      return gruposCompletos(pregunta.grupos ?? [], (id) => r.grupos?.[id]?.length ?? 0) && enSusGrupos(pregunta, r.grupos ?? {});
    case 'abierta':
      return textoAbiertoCompleto(r.texto);
  }
}

/** Cuerpo de la respuesta para `POST /intentos/:id/respuestas`. */
export function aPayload(pregunta: PreguntaPublica, r: RespuestaUi | undefined): RespuestaPayload {
  switch (pregunta.tipo) {
    case 'grupos':
      return {
        preguntaId: pregunta.id,
        grupos: Object.fromEntries((pregunta.grupos ?? []).map((g) => [g.id, [...(r?.grupos?.[g.id] ?? [])]])),
      };
    case 'abierta':
      return { preguntaId: pregunta.id, texto: (r?.texto ?? '').trim().slice(0, MAX_RESPUESTA_ABIERTA) };
    default:
      return { preguntaId: pregunta.id, opcionIds: [...(r?.opcionIds ?? [])] };
  }
}

/** Texto de la respuesta en el resumen (`null` = sin responder). */
export function resumenRespuesta(pregunta: PreguntaPublica, r: RespuestaUi | undefined): string | null {
  if (!respuestaCompleta(pregunta, r) || !r) return null;
  const texto = (id: string) => pregunta.opciones.find((o) => o.id === id)?.texto ?? '';
  if (pregunta.tipo === 'abierta') return r.texto?.trim() ?? null;
  if (pregunta.tipo === 'grupos') {
    return (pregunta.grupos ?? [])
      .map((g, i) => `${tituloDeGrupo(g.titulo, i)}: ${(r.grupos?.[g.id] ?? []).map(texto).join(', ')}`)
      .join(' · ');
  }
  return (r.opcionIds ?? []).map(texto).join(' · ');
}

const conOpciones = (ids: readonly string[]): RespuestaUi | null => (ids.length > 0 ? { opcionIds: ids } : null);

/** Por grupo, sus opciones válidas sin repetir entre grupos y sin pasarse de lo que admite. */
function gruposValidos(
  pregunta: PreguntaPublica,
  r: RespuestaUi,
  validos: (ids: readonly string[] | undefined) => string[],
): RespuestaUi | null {
  const grupos: Record<string, readonly string[]> = {};
  const usadas = new Set<string>();
  for (const g of pregunta.grupos ?? []) {
    const propias = new Set(opcionesDelGrupo(pregunta, g.id).map((o) => o.id));
    const ids = validos(r.grupos?.[g.id])
      .filter((id) => propias.has(id) && !usadas.has(id))
      .slice(0, g.seleccionar);
    ids.forEach((id) => usadas.add(id));
    grupos[g.id] = ids;
  }
  return usadas.size > 0 ? { grupos } : null;
}

/** Conserva del borrador solo lo que sigue siendo válido para la pregunta (opciones suyas, sin pasarse del límite). */
export function limpiarRespuesta(pregunta: PreguntaPublica, r: RespuestaUi): RespuestaUi | null {
  const propias = new Set(pregunta.opciones.map((o) => o.id));
  const validos = (ids: readonly string[] | undefined) => [...new Set((ids ?? []).filter((id) => propias.has(id)))];
  switch (pregunta.tipo) {
    case 'unica':
      return conOpciones(validos(r.opcionIds).slice(0, 1));
    case 'multiple_exacta':
      return conOpciones(validos(r.opcionIds));
    case 'multiple_n':
      return conOpciones(validos(r.opcionIds).slice(0, pregunta.seleccionar ?? 1));
    case 'grupos':
      return gruposValidos(pregunta, r, validos);
    case 'abierta':
      return typeof r.texto === 'string' ? { texto: r.texto.slice(0, MAX_RESPUESTA_ABIERTA) } : null;
  }
}
