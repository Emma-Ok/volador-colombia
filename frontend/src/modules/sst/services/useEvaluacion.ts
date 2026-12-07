import { useCallback, useEffect, useRef, useState } from 'react';
import type { IntentoActivo, ResultadoIntento } from '@volador/shared';
import { enviarRespuestas, iniciarIntento } from '@modules/sst/services/capacitacionApi';
import { useRecorrido } from '@modules/sst/lib/recorrido';
import { clearDraft, loadDraft, saveDraft } from '@modules/sst/services/evaluacionDraft';
import { aPayload, alternar, limpiarRespuesta, type RespuestaUi } from '@modules/sst/lib/evaluacion';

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
  | { readonly kind: 'exhausted' };

export interface UseEvaluacionOptions {
  readonly cursoId: string;
  readonly texts: { readonly loadError: string; readonly submitError: string };
  /** Ingreso (con regreso a la evaluación) y video del curso, para los casos que exigen salir de aquí. */
  readonly hrefs: { readonly login: string; readonly video: string };
  /** Resultado calificado por el servidor (el recorrido refresca el programa). */
  readonly onResultado?: ((resultado: ResultadoIntento) => void) | undefined;
}

/** Solo conserva respuestas que siguen siendo de este intento (el borrador puede ser viejo o estar alterado). */
function respuestasValidas(
  intento: IntentoActivo,
  guardadas: Readonly<Record<string, RespuestaUi>>,
): Record<string, RespuestaUi> {
  const validas: Record<string, RespuestaUi> = {};
  for (const pregunta of intento.preguntas) {
    const guardada = guardadas[pregunta.id];
    const limpia = guardada ? limpiarRespuesta(pregunta, guardada) : null;
    if (limpia) validas[pregunta.id] = limpia;
  }
  return validas;
}

/**
 * Estado de la evaluación (actividad del recorrido `/sst`). Abre o retoma el intento en el servidor, guarda el
 * borrador en `sessionStorage` y envía las respuestas: la calificación la hace el backend.
 */
export function useEvaluacion({ cursoId, texts, hrefs, onResultado }: UseEvaluacionOptions) {
  const { api } = useRecorrido();
  const [view, setView] = useState<EvaluacionView>({ kind: 'loading' });
  const cargando = useRef(false);
  const onResultadoRef = useRef(onResultado);
  onResultadoRef.current = onResultado;

  const redirigir = useCallback((href: string) => window.location.assign(href), []);

  const cargar = useCallback(async () => {
    if (cargando.current) return;
    cargando.current = true;
    setView({ kind: 'loading' });
    const result = await iniciarIntento(api, cursoId);
    cargando.current = false;
    if (result.ok) {
      const intento = result.data;
      const borrador = loadDraft(intento.intentoId);
      const respuestas = borrador ? respuestasValidas(intento, borrador.respuestas) : {};
      const indice = borrador?.indice ?? 0;
      setView({
        kind: 'answering',
        intento,
        respuestas,
        indice: indice !== null && indice < intento.preguntas.length ? indice : null,
        restored: Object.keys(respuestas).length > 0,
        submitting: false,
        submitError: null,
      });
      return;
    }
    if (result.status === 401) return redirigir(hrefs.login);
    // Ya aprobada (p. ej. en otra pestaña): la página la muestra completa.
    if (result.code === 'evaluacion_aprobada') return window.location.reload();
    if (result.code === 'video_pendiente') return redirigir(hrefs.video);
    if (result.code === 'intentos_agotados') return setView({ kind: 'exhausted' });
    // Bloqueada por su dependencia u otro motivo: el mensaje del servidor dice qué falta.
    setView({ kind: 'load-error', message: result.message || texts.loadError });
  }, [api, cursoId, redirigir, hrefs.login, hrefs.video, texts.loadError]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // Borrador: cada cambio de respuesta o de pantalla se guarda (sobrevive a una recarga).
  useEffect(() => {
    if (view.kind !== 'answering') return;
    saveDraft(view.intento.intentoId, { respuestas: view.respuestas, indice: view.indice });
  }, [view]);

  const actualizar = useCallback((cambio: (v: Extract<EvaluacionView, { kind: 'answering' }>) => EvaluacionView) => {
    setView((actual) => (actual.kind === 'answering' && !actual.submitting ? cambio(actual) : actual));
  }, []);

  /** Marca o desmarca una opción (en `grupos`, dentro de `grupoId`). */
  const elegir = useCallback(
    (preguntaId: string, opcionId: string, grupoId?: string) =>
      actualizar((v) => {
        const pregunta = v.intento.preguntas.find((p) => p.id === preguntaId);
        if (!pregunta) return v;
        const respuesta = alternar(pregunta, v.respuestas[preguntaId], opcionId, grupoId);
        return { ...v, respuestas: { ...v.respuestas, [preguntaId]: respuesta }, submitError: null };
      }),
    [actualizar],
  );

  /** Pregunta abierta: el texto escrito. */
  const escribir = useCallback(
    (preguntaId: string, texto: string) =>
      actualizar((v) => ({ ...v, respuestas: { ...v.respuestas, [preguntaId]: { texto } }, submitError: null })),
    [actualizar],
  );

  const irA = useCallback((indice: number | null) => actualizar((v) => ({ ...v, indice, restored: false })), [actualizar]);

  const enviar = useCallback(async () => {
    if (view.kind !== 'answering' || view.submitting) return;
    const { intento, respuestas } = view;
    setView({ ...view, submitting: true, submitError: null });
    const result = await enviarRespuestas(api, {
      intentoId: intento.intentoId,
      respuestas: intento.preguntas.map((p) => aPayload(p, respuestas[p.id])),
    });
    if (result.ok) {
      clearDraft(intento.intentoId);
      setView({ kind: 'result', resultado: result.data });
      onResultadoRef.current?.(result.data);
      return;
    }
    if (result.status === 401) return redirigir(hrefs.login);
    if (result.code === 'intento_cerrado') {
      // Ya se calificó (p. ej. doble envío): se recarga el estado real desde el servidor.
      clearDraft(intento.intentoId);
      void cargar();
      return;
    }
    setView((actual) =>
      actual.kind === 'answering'
        ? { ...actual, submitting: false, submitError: result.status === 0 || !result.message ? texts.submitError : result.message }
        : actual,
    );
  }, [api, view, cargar, redirigir, hrefs.login, texts.submitError]);

  return { view, cargar, elegir, escribir, irA, enviar };
}
