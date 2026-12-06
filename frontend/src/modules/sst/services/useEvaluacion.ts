import { useCallback, useEffect, useRef, useState } from 'react';
import type { IntentoActivo, ResultadoIntento } from '@volador/shared';
import { cursoHref, evaluacionHref, ingresarHref, peligrosHref } from '@modules/sst/lib/capacitacion';
import { enviarRespuestas, iniciarIntento } from '@modules/sst/services/capacitacionApi';
import { clearDraft, loadDraft, saveDraft } from '@modules/sst/services/evaluacionDraft';

/** Pantallas de la evaluación (una cosa a la vez). */
export type EvaluacionView =
  | { readonly kind: 'loading' }
  | { readonly kind: 'load-error'; readonly message: string }
  | {
      readonly kind: 'answering';
      readonly intento: IntentoActivo;
      /** preguntaId → opcionId elegida. */
      readonly respuestas: Readonly<Record<string, string>>;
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
}

/** Solo conserva respuestas que siguen siendo de este intento (el borrador puede ser viejo o estar alterado). */
function respuestasValidas(intento: IntentoActivo, guardadas: Readonly<Record<string, string>>): Record<string, string> {
  const validas: Record<string, string> = {};
  for (const pregunta of intento.preguntas) {
    const opcionId = guardadas[pregunta.id];
    if (opcionId && pregunta.opciones.some((o) => o.id === opcionId)) validas[pregunta.id] = opcionId;
  }
  return validas;
}

/**
 * Estado de la evaluación (isla de `/sst/capacitacion/[cursoId]/evaluacion`). Abre o retoma el intento en el
 * servidor, guarda el borrador en `sessionStorage` y envía las respuestas: la calificación la hace el backend.
 */
export function useEvaluacion({ cursoId, texts }: UseEvaluacionOptions) {
  const [view, setView] = useState<EvaluacionView>({ kind: 'loading' });
  const cargando = useRef(false);

  const redirigir = useCallback((href: string) => window.location.assign(href), []);

  const cargar = useCallback(async () => {
    if (cargando.current) return;
    cargando.current = true;
    setView({ kind: 'loading' });
    const result = await iniciarIntento(cursoId);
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
    if (result.status === 401) return redirigir(ingresarHref({ next: evaluacionHref(cursoId) }));
    // Ya aprobada: la página decide (paso 3 si falta, si no el certificado).
    if (result.code === 'evaluacion_aprobada') return redirigir(peligrosHref(cursoId));
    if (result.code === 'video_pendiente') return redirigir(cursoHref(cursoId));
    if (result.code === 'intentos_agotados') return setView({ kind: 'exhausted' });
    setView({ kind: 'load-error', message: result.message || texts.loadError });
  }, [cursoId, redirigir, texts.loadError]);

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

  const elegir = useCallback(
    (preguntaId: string, opcionId: string) =>
      actualizar((v) => ({ ...v, respuestas: { ...v.respuestas, [preguntaId]: opcionId }, submitError: null })),
    [actualizar],
  );

  const irA = useCallback((indice: number | null) => actualizar((v) => ({ ...v, indice, restored: false })), [actualizar]);

  const enviar = useCallback(async () => {
    if (view.kind !== 'answering' || view.submitting) return;
    const { intento, respuestas } = view;
    setView({ ...view, submitting: true, submitError: null });
    const result = await enviarRespuestas({
      intentoId: intento.intentoId,
      respuestas: intento.preguntas.map((p) => ({ preguntaId: p.id, opcionId: respuestas[p.id] ?? '' })),
    });
    if (result.ok) {
      clearDraft(intento.intentoId);
      setView({ kind: 'result', resultado: result.data });
      return;
    }
    if (result.status === 401) return redirigir(ingresarHref({ next: evaluacionHref(cursoId) }));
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
  }, [view, cursoId, cargar, redirigir, texts.submitError]);

  return { view, cargar, elegir, irA, enviar };
}
