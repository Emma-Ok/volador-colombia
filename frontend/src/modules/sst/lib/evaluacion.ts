import type { PreguntaPublica, RespuestaPayload } from '@volador/shared';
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

/** Marca o desmarca una opción (en `grupos`, dentro de `grupoId`), respetando cuántas se pueden elegir. */
export function alternar(pregunta: PreguntaPublica, actual: RespuestaUi | undefined, opcionId: string, grupoId?: string): RespuestaUi {
  const ids = actual?.opcionIds ?? [];
  switch (pregunta.tipo) {
    case 'unica':
      return { opcionIds: [opcionId] };
    case 'multiple_exacta':
      return { opcionIds: ids.includes(opcionId) ? sin(ids, opcionId) : [...ids, opcionId] };
    case 'multiple_n': {
      if (ids.includes(opcionId)) return { opcionIds: sin(ids, opcionId) };
      // Lleno: no se agrega (hay que desmarcar otra primero).
      return ids.length >= (pregunta.seleccionar ?? 1) ? { opcionIds: ids } : { opcionIds: [...ids, opcionId] };
    }
    case 'grupos': {
      const grupo = pregunta.grupos?.find((g) => g.id === grupoId);
      if (!grupo) return actual ?? {};
      // Una opción va en un solo grupo: se quita de los demás.
      const grupos: Record<string, readonly string[]> = {};
      for (const g of pregunta.grupos ?? []) grupos[g.id] = sin(actual?.grupos?.[g.id] ?? [], opcionId);
      const propias = actual?.grupos?.[grupo.id] ?? [];
      if (propias.includes(opcionId)) return { grupos };
      grupos[grupo.id] = grupo.seleccionar === 1 ? [opcionId] : [...sin(propias, opcionId), opcionId].slice(-grupo.seleccionar);
      return { grupos };
    }
    case 'abierta':
      return actual ?? {};
  }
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
      return gruposCompletos(pregunta.grupos ?? [], (id) => r.grupos?.[id]?.length ?? 0);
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
    return (pregunta.grupos ?? []).map((g) => `${g.titulo}: ${(r.grupos?.[g.id] ?? []).map(texto).join(', ')}`).join(' · ');
  }
  return (r.opcionIds ?? []).map(texto).join(' · ');
}

/** Conserva del borrador solo lo que sigue siendo válido para la pregunta (opciones suyas, sin pasarse del límite). */
export function limpiarRespuesta(pregunta: PreguntaPublica, r: RespuestaUi): RespuestaUi | null {
  const propias = new Set(pregunta.opciones.map((o) => o.id));
  const validos = (ids: readonly string[] | undefined) => [...new Set((ids ?? []).filter((id) => propias.has(id)))];
  switch (pregunta.tipo) {
    case 'unica': {
      const ids = validos(r.opcionIds).slice(0, 1);
      return ids.length > 0 ? { opcionIds: ids } : null;
    }
    case 'multiple_exacta':
    case 'multiple_n': {
      const ids = validos(r.opcionIds).slice(0, pregunta.tipo === 'multiple_n' ? (pregunta.seleccionar ?? 1) : undefined);
      return ids.length > 0 ? { opcionIds: ids } : null;
    }
    case 'grupos': {
      const grupos: Record<string, readonly string[]> = {};
      const usadas = new Set<string>();
      for (const g of pregunta.grupos ?? []) {
        const ids = validos(r.grupos?.[g.id]).filter((id) => !usadas.has(id)).slice(0, g.seleccionar);
        ids.forEach((id) => usadas.add(id));
        grupos[g.id] = ids;
      }
      return usadas.size > 0 ? { grupos } : null;
    }
    case 'abierta':
      return typeof r.texto === 'string' ? { texto: r.texto.slice(0, MAX_RESPUESTA_ABIERTA) } : null;
  }
}
