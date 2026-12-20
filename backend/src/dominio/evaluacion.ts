import type { EnviarRespuestasPayload, PreguntaPublica, RespuestaPayload } from '@volador/shared';
import {
  apruebaIntento,
  minimoParaAprobar,
  opcionesEnSuGrupo,
  totalesDelIntento,
  type TotalesIntento,
} from '@volador/shared/evaluaciones/calificar';
import {
  ESCALA_DESEMPENO,
  gruposCompletos,
  seleccionCompleta,
  textoAbiertoCompleto,
  type Desempeno,
  type ModoNota,
  type TipoPregunta,
} from '@volador/shared/reglas';
import type { Intento, PreguntaConOpciones, RespuestaCalificada, RespuestaElegida } from '../puertos/evaluacion.ts';

// ── Lógica pura (sin E/S): el servidor elige, baraja y califica ──────────────────────────────────────────────

/** Copia barajada (Fisher–Yates). `aleatorio` devuelve un número en [0, 1). */
export function barajar<T>(items: readonly T[], aleatorio: () => number): T[] {
  const copia = [...items];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(aleatorio() * (i + 1));
    const actual = copia[i] as T;
    copia[i] = copia[j] as T;
    copia[j] = actual;
  }
  return copia;
}

/** Tipo efectivo (las preguntas anteriores a 0009 son de opción única). */
export function tipoDe(pregunta: PreguntaConOpciones): TipoPregunta {
  return pregunta.tipo ?? 'unica';
}

/** ¿Cuenta en la nota automática? (`abierta` nunca). */
export function seCalifica(pregunta: PreguntaConOpciones): boolean {
  return tipoDe(pregunta) !== 'abierta' && pregunta.califica !== false;
}

/**
 * Puntos que vale la pregunta (0013): por defecto 1, así el puntaje es el número de respuestas correctas. En modo
 * `aciertos` (0016) cada pregunta vale 1 aunque tenga puntos.
 */
export function puntosDe(pregunta: PreguntaConOpciones, modo: ModoNota = 'puntaje'): number {
  return modo === 'aciertos' ? 1 : (pregunta.puntos ?? 1);
}

/** Puntos de todas las preguntas del intento y de las que se califican solas (en el modo de nota de la versión). */
export function totales(preguntas: readonly PreguntaConOpciones[], modo: ModoNota = 'puntaje'): TotalesIntento {
  return totalesDelIntento(preguntas.map((p) => ({ puntos: puntosDe(p, modo), califica: seCalifica(p) })));
}

/**
 * Puntaje del intento: suma de los puntos de las respuestas correctas. `total` = puntos de las preguntas que se
 * califican solas (las que revisa el responsable no cuentan en el denominador) y `aprobado` exige la proporción de
 * la nota mínima sobre el total configurado (`apruebaIntento`: 10 de 12 con 2 para revisar → 9 de 10 aprueba).
 */
export function puntuar(
  preguntas: readonly PreguntaConOpciones[],
  calificadas: readonly { readonly preguntaId: string; readonly correcta: boolean | null }[],
  modo: ModoNota,
  notaMinima: number,
): { readonly puntaje: number; readonly total: number; readonly aprobado: boolean; readonly minimo: number } {
  const puntos = new Map(preguntas.map((p) => [p.id, puntosDe(p, modo)]));
  const puntaje = calificadas.reduce((t, r) => t + (r.correcta === true ? (puntos.get(r.preguntaId) ?? 0) : 0), 0);
  const t = totales(preguntas, modo);
  return { puntaje, total: t.calificable, aprobado: apruebaIntento(puntaje, notaMinima, t), minimo: minimoParaAprobar(notaMinima, t) };
}

/**
 * Una pregunta es utilizable si su configuración permite responderla (y, si se califica, acertarla):
 * unica = 2+ opciones y exactamente una correcta; multiple_exacta = 2+ opciones (y 1+ correcta si se califica);
 * multiple_n = al menos `seleccionar` opciones válidas; grupos = en cada grupo, `seleccionar` opciones válidas de
 * ese grupo; abierta = sin opciones y sin calificación automática.
 */
export function preguntaValida(pregunta: PreguntaConOpciones): boolean {
  const { opciones } = pregunta;
  const correctas = opciones.filter((o) => o.esCorrecta);
  switch (tipoDe(pregunta)) {
    case 'unica':
      return opciones.length >= 2 && correctas.length === 1;
    case 'multiple_exacta':
      return opciones.length >= 2 && (!seCalifica(pregunta) || correctas.length >= 1);
    case 'multiple_n':
      return elegirNValida(pregunta, correctas.length);
    case 'grupos':
      return gruposValidos(pregunta, correctas);
    case 'abierta':
      return opciones.length === 0 && !seCalifica(pregunta);
  }
}

/** Elegir N: N ≥ 1, al menos N opciones y, si se califica, al menos N correctas. */
function elegirNValida(pregunta: PreguntaConOpciones, correctas: number): boolean {
  const n = pregunta.seleccionar ?? 0;
  return n >= 1 && pregunta.opciones.length >= n && (!seCalifica(pregunta) || correctas >= n);
}

/** Grupos sin ids repetidos, opciones suficientes para todos y, si se califica, sus correctas en cada grupo. */
function gruposValidos(pregunta: PreguntaConOpciones, correctas: readonly PreguntaConOpciones['opciones'][number][]): boolean {
  const grupos = pregunta.grupos ?? [];
  if (grupos.length === 0 || new Set(grupos.map((g) => g.id)).size !== grupos.length) return false;
  const requeridas = grupos.reduce((t, g) => t + g.seleccionar, 0);
  if (pregunta.opciones.length < requeridas) return false;
  return !seCalifica(pregunta) || grupos.every((g) => correctas.filter((o) => o.grupo === g.id).length >= g.seleccionar);
}

/**
 * Vista pública: enunciado, ayuda, tipo y opciones barajadas SIN `esCorrecta` (en `grupos`, con el id de su grupo
 * para mostrarlas dentro de él). Las opciones fijas ("Todas las anteriores", "No aplica") quedan al final.
 */
export function aPreguntaPublica(pregunta: PreguntaConOpciones, aleatorio: () => number): PreguntaPublica {
  const libres = pregunta.opciones.filter((o) => !o.fija);
  const fijas = pregunta.opciones.filter((o) => o.fija);
  return {
    id: pregunta.id,
    tipo: tipoDe(pregunta),
    enunciado: pregunta.enunciado,
    ayuda: pregunta.ayuda ?? null,
    seleccionar: tipoDe(pregunta) === 'multiple_n' ? (pregunta.seleccionar ?? null) : null,
    grupos: tipoDe(pregunta) === 'grupos' ? (pregunta.grupos ?? []).map((g) => ({ ...g })) : null,
    califica: seCalifica(pregunta),
    opciones: [...barajar(libres, aleatorio), ...fijas].map(({ id, texto, grupo }) =>
      tipoDe(pregunta) === 'grupos' && grupo ? { id, texto, grupo } : { id, texto },
    ),
  };
}

/** Ids distintos y todos de la pregunta. */
function idsValidos(ids: readonly string[], pregunta: PreguntaConOpciones): boolean {
  const propias = new Set(pregunta.opciones.map((o) => o.id));
  return new Set(ids).size === ids.length && ids.every((id) => propias.has(id));
}

/** Valida una respuesta contra su pregunta y la normaliza; `null` si no encaja con el tipo. */
export function validarRespuesta(pregunta: PreguntaConOpciones, r: RespuestaPayload): RespuestaElegida | null {
  const tipo = tipoDe(pregunta);
  switch (tipo) {
    case 'unica':
    case 'multiple_exacta':
    case 'multiple_n':
      return respuestaDeOpciones(pregunta, tipo, r);
    case 'grupos':
      return respuestaDeGrupos(pregunta, r);
    case 'abierta':
      return respuestaAbierta(pregunta, r);
  }
}

/** Única, múltiple exacta y elegir N: solo `opcionIds`, en la cantidad que pide el tipo y todas de la pregunta. */
function respuestaDeOpciones(
  pregunta: PreguntaConOpciones,
  tipo: 'unica' | 'multiple_exacta' | 'multiple_n',
  r: RespuestaPayload,
): RespuestaElegida | null {
  const opcionIds = r.opcionIds ?? [];
  if (r.grupos || r.texto !== undefined) return null;
  if (!seleccionCompleta(tipo, opcionIds.length, pregunta.seleccionar ?? null) || !idsValidos(opcionIds, pregunta)) return null;
  return { preguntaId: pregunta.id, opcionIds, grupos: null, texto: null };
}

/**
 * Grupos: solo `grupos`, uno por cada grupo de la pregunta con exactamente las opciones que pide, cada una de ESE
 * grupo y sin repetir opciones. Una opción puesta en otro grupo no encaja (400 sin gastar el intento).
 */
function respuestaDeGrupos(pregunta: PreguntaConOpciones, r: RespuestaPayload): RespuestaElegida | null {
  const grupos = pregunta.grupos ?? [];
  const enviados = r.grupos;
  if (!enviados || r.texto !== undefined || (r.opcionIds ?? []).length > 0) return null;
  if (Object.keys(enviados).length !== grupos.length) return null;
  // Un grupo ausente cuenta -1: nunca completa.
  if (!gruposCompletos(grupos, (id) => enviados[id]?.length ?? -1)) return null;
  const porGrupo: Record<string, readonly string[]> = {};
  const todas: string[] = [];
  for (const g of grupos) {
    const ids = enviados[g.id];
    if (!ids) return null;
    porGrupo[g.id] = ids;
    todas.push(...ids);
  }
  // Una opción no puede ir en dos grupos, y cada una va en el suyo.
  if (!idsValidos(todas, pregunta)) return null;
  const grupoDe = new Map(pregunta.opciones.map((o) => [o.id, o.grupo]));
  if (!opcionesEnSuGrupo(porGrupo, (id) => grupoDe.get(id))) return null;
  return { preguntaId: pregunta.id, opcionIds: todas, grupos: porGrupo, texto: null };
}

/** Abierta: solo texto, no vacío. */
function respuestaAbierta(pregunta: PreguntaConOpciones, r: RespuestaPayload): RespuestaElegida | null {
  const texto = r.texto?.trim() ?? '';
  if (r.grupos || (r.opcionIds ?? []).length > 0 || !textoAbiertoCompleto(texto)) return null;
  return { preguntaId: pregunta.id, opcionIds: [], grupos: null, texto };
}

/**
 * Las respuestas deben corresponder exactamente a las preguntas del intento: una por pregunta, sin repetidas ni
 * ajenas, y cada una debe encajar con su pregunta. Devuelve las respuestas en el orden del intento o `null`.
 */
export function validarRespuestas(
  preguntasIds: readonly string[],
  preguntas: readonly PreguntaConOpciones[],
  respuestas: EnviarRespuestasPayload['respuestas'],
): RespuestaElegida[] | null {
  const enviadas = new Map<string, RespuestaPayload>();
  for (const r of respuestas) {
    if (enviadas.has(r.preguntaId)) return null;
    enviadas.set(r.preguntaId, r);
  }
  if (enviadas.size !== preguntasIds.length) return null;
  const porId = new Map(preguntas.map((p) => [p.id, p]));
  const ordenadas: RespuestaElegida[] = [];
  for (const preguntaId of preguntasIds) {
    const enviada = enviadas.get(preguntaId);
    const pregunta = porId.get(preguntaId);
    if (!enviada || !pregunta) return null;
    const valida = validarRespuesta(pregunta, enviada);
    if (!valida) return null;
    ordenadas.push(valida);
  }
  return ordenadas;
}

/** ¿Acertó? `null` si la pregunta no se califica sola. */
export function esCorrecta(pregunta: PreguntaConOpciones, r: RespuestaElegida): boolean | null {
  if (!seCalifica(pregunta)) return null;
  const porId = new Map(pregunta.opciones.map((o) => [o.id, o]));
  const validas = (ids: readonly string[]) => ids.every((id) => porId.get(id)?.esCorrecta === true);
  switch (tipoDe(pregunta)) {
    case 'unica':
    case 'multiple_n':
      return r.opcionIds.length > 0 && validas(r.opcionIds);
    case 'multiple_exacta': {
      const correctas = pregunta.opciones.filter((o) => o.esCorrecta).map((o) => o.id);
      return r.opcionIds.length === correctas.length && validas(r.opcionIds);
    }
    case 'grupos':
      return (pregunta.grupos ?? []).every((g) => {
        const ids = r.grupos?.[g.id] ?? [];
        return (
          ids.length === g.seleccionar &&
          ids.every((id) => {
            const o = porId.get(id);
            return o?.esCorrecta === true && o.grupo === g.id;
          })
        );
      });
    case 'abierta':
      return null;
  }
}

/** Califica cada respuesta (en el orden recibido). */
export function calificarRespuestas(
  preguntas: readonly PreguntaConOpciones[],
  respuestas: readonly RespuestaElegida[],
): RespuestaCalificada[] {
  const porId = new Map(preguntas.map((p) => [p.id, p]));
  return respuestas.map((r) => {
    const pregunta = porId.get(r.preguntaId);
    return { ...r, correcta: pregunta ? esCorrecta(pregunta, r) : false };
  });
}

/** Puntaje = número de respuestas correctas (las que no se califican solas no suman). */
export function calificar(preguntas: readonly PreguntaConOpciones[], respuestas: readonly RespuestaElegida[]): number {
  return calificarRespuestas(preguntas, respuestas).filter((r) => r.correcta === true).length;
}

/** Nota de 0 a 10 con un decimal (SST-FOR-093: 0,83 por correcta sobre 12). */
export function nota(puntaje: number, total: number): number {
  return total > 0 ? Math.round((puntaje * ESCALA_DESEMPENO.notaMaxima * 10) / total) / 10 : 0;
}

/** Escala del formato: insatisfactorio (< 8/12), bueno (8–9/12), alto desempeño (10–12/12). */
export function desempeno(puntaje: number, total: number): Desempeno {
  const fraccion = total > 0 ? puntaje / total : 0;
  // Margen para el redondeo binario (10/12 debe ser "alto").
  if (fraccion + 1e-9 >= ESCALA_DESEMPENO.alto) return 'alto';
  if (fraccion + 1e-9 >= ESCALA_DESEMPENO.bueno) return 'bueno';
  return 'insatisfactorio';
}

interface ResumenIntentos {
  readonly abierto: Intento | undefined;
  readonly finalizados: number;
  readonly aprobado: boolean;
}

export function resumir(intentos: readonly Intento[]): ResumenIntentos {
  return {
    abierto: intentos.find((i) => i.finalizadoAt === null),
    finalizados: intentos.filter((i) => i.finalizadoAt !== null).length,
    aprobado: intentos.some((i) => i.aprobado === true),
  };
}
