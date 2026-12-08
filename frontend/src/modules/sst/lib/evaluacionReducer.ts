import type { IntentoActivo, ResultadoIntento } from '@volador/shared';
import { alternar, limpiarRespuesta, type RespuestaUi } from '@modules/sst/lib/evaluacion';

/** Pantallas de la evaluación (una cosa a la vez). */
export type EvaluacionView =
  | { readonly kind: 'loading' }
  | { readonly kind: 'load-error'; readonly message: string }
  | {
      readonly kind: 'answering';
      readonly intento: IntentoActivo;
      /** preguntaId → respuesta (opciones, grupos o texto). */
      readonly respuestas: Readonly<Record<string, RespuestaUi>>;
      /** Índice de la pregunta en pantalla; `null` = resumen antes de enviar. */
      readonly indice: number | null;
      readonly restored: boolean;
      readonly submitting: boolean;
      readonly submitError: string | null;
    }
  | { readonly kind: 'result'; readonly resultado: ResultadoIntento }
  /** 403 `intentos_agotados` al abrir (sin reinicio aplicado): debe volver al video. */
  | { readonly kind: 'exhausted' }
  /** Enviada sin señal: las respuestas esperan la red en la cola (vista derivada en `useEvaluacion`, no del reducer). */
  | { readonly kind: 'queued' };

type Respondiendo = Extract<EvaluacionView, { kind: 'answering' }>;

/** Borrador guardado en `sessionStorage` para este intento. */
export interface BorradorEvaluacion {
  readonly respuestas: Readonly<Record<string, RespuestaUi>>;
  readonly indice: number | null;
}

export type AccionEvaluacion =
  | { readonly tipo: 'cargar' }
  | { readonly tipo: 'cargado'; readonly intento: IntentoActivo; readonly borrador: BorradorEvaluacion | null }
  | { readonly tipo: 'agotada' }
  | { readonly tipo: 'errorCarga'; readonly message: string }
  | { readonly tipo: 'elegir'; readonly preguntaId: string; readonly opcionId: string; readonly grupoId?: string | undefined }
  | { readonly tipo: 'escribir'; readonly preguntaId: string; readonly texto: string }
  | { readonly tipo: 'irA'; readonly indice: number | null }
  | { readonly tipo: 'enviando' }
  | { readonly tipo: 'resultado'; readonly resultado: ResultadoIntento }
  | { readonly tipo: 'errorEnvio'; readonly message: string };

/** Solo conserva respuestas que siguen siendo de este intento (el borrador puede ser viejo o estar alterado). */
function respuestasValidas(intento: IntentoActivo, guardadas: Readonly<Record<string, RespuestaUi>>): Record<string, RespuestaUi> {
  const validas: Record<string, RespuestaUi> = {};
  for (const pregunta of intento.preguntas) {
    const guardada = guardadas[pregunta.id];
    const limpia = guardada ? limpiarRespuesta(pregunta, guardada) : null;
    if (limpia) validas[pregunta.id] = limpia;
  }
  return validas;
}

function abrir(intento: IntentoActivo, borrador: BorradorEvaluacion | null): Respondiendo {
  const respuestas = borrador ? respuestasValidas(intento, borrador.respuestas) : {};
  const indice = borrador?.indice ?? 0;
  return {
    kind: 'answering',
    intento,
    respuestas,
    indice: indice !== null && indice < intento.preguntas.length ? indice : null,
    restored: Object.keys(respuestas).length > 0,
    submitting: false,
    submitError: null,
  };
}

/** Cambios mientras responde (no durante el envío). */
function responder(v: Respondiendo, accion: AccionEvaluacion): EvaluacionView {
  switch (accion.tipo) {
    case 'elegir': {
      const pregunta = v.intento.preguntas.find((p) => p.id === accion.preguntaId);
      if (!pregunta) return v;
      const respuesta = alternar(pregunta, v.respuestas[accion.preguntaId], accion.opcionId, accion.grupoId);
      return { ...v, respuestas: { ...v.respuestas, [accion.preguntaId]: respuesta }, submitError: null };
    }
    case 'escribir':
      return { ...v, respuestas: { ...v.respuestas, [accion.preguntaId]: { texto: accion.texto } }, submitError: null };
    case 'irA':
      return { ...v, indice: accion.indice, restored: false };
    case 'enviando':
      return { ...v, submitting: true, submitError: null };
    default:
      return v;
  }
}

/** Reducer puro de la evaluación: la pantalla actual y cada cambio con nombre. */
export function reducirEvaluacion(view: EvaluacionView, accion: AccionEvaluacion): EvaluacionView {
  switch (accion.tipo) {
    case 'cargar':
      return { kind: 'loading' };
    case 'cargado':
      return abrir(accion.intento, accion.borrador);
    case 'agotada':
      return { kind: 'exhausted' };
    case 'errorCarga':
      return { kind: 'load-error', message: accion.message };
    case 'resultado':
      return { kind: 'result', resultado: accion.resultado };
    case 'errorEnvio':
      return view.kind === 'answering' ? { ...view, submitting: false, submitError: accion.message } : view;
    default:
      return view.kind === 'answering' && !view.submitting ? responder(view, accion) : view;
  }
}
