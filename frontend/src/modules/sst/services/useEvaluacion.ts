import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { ResultadoIntento } from '@volador/shared';
import { enviarRespuestas, iniciarIntento } from '@modules/sst/services/capacitacionApi';
import { useRecorrido } from '@modules/sst/lib/recorrido';
import { clearDraft, loadDraft, saveDraft } from '@modules/sst/services/evaluacionDraft';
import { aPayload } from '@modules/sst/lib/evaluacion';
import { reducirEvaluacion } from '@modules/sst/lib/evaluacionReducer';
import { mensajeDeError } from '@core/api/mensajes';

export type { EvaluacionView } from '@modules/sst/lib/evaluacionReducer';

export interface UseEvaluacionOptions {
  readonly cursoId: string;
  readonly texts: { readonly loadError: string; readonly submitError: string };
  /** Ingreso (con regreso a la evaluación) y video del curso, para los casos que exigen salir de aquí. */
  readonly hrefs: { readonly login: string; readonly video: string };
  /** Resultado calificado por el servidor (el recorrido refresca el programa). */
  readonly onResultado?: ((resultado: ResultadoIntento) => void) | undefined;
}

/**
 * Estado de la evaluación (actividad del recorrido `/sst`). Abre o retoma el intento en el servidor, guarda el
 * borrador en `sessionStorage` y envía las respuestas: la calificación la hace el backend. Las transiciones de
 * pantalla están en `reducirEvaluacion` (puro).
 */
export function useEvaluacion({ cursoId, texts, hrefs, onResultado }: UseEvaluacionOptions) {
  const { api } = useRecorrido();
  const [view, dispatch] = useReducer(reducirEvaluacion, { kind: 'loading' });
  const cargando = useRef(false);
  const onResultadoRef = useRef(onResultado);
  onResultadoRef.current = onResultado;

  const redirigir = useCallback((href: string) => window.location.assign(href), []);

  const cargar = useCallback(async () => {
    if (cargando.current) return;
    cargando.current = true;
    dispatch({ tipo: 'cargar' });
    const result = await iniciarIntento(api, cursoId);
    cargando.current = false;
    if (result.ok) return dispatch({ tipo: 'cargado', intento: result.data, borrador: loadDraft(result.data.intentoId) });
    if (result.status === 401) return redirigir(hrefs.login);
    // Ya aprobada (p. ej. en otra pestaña): la página la muestra completa.
    if (result.codigo === 'evaluacion_aprobada') return window.location.reload();
    if (result.codigo === 'video_pendiente') return redirigir(hrefs.video);
    if (result.codigo === 'intentos_agotados') return dispatch({ tipo: 'agotada' });
    // Bloqueada por su dependencia u otro motivo: el mensaje del servidor dice qué falta.
    dispatch({ tipo: 'errorCarga', message: mensajeDeError(result, { respaldo: texts.loadError }) });
  }, [api, cursoId, redirigir, hrefs.login, hrefs.video, texts.loadError]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // Borrador: cada cambio de respuesta o de pantalla se guarda (sobrevive a una recarga).
  useEffect(() => {
    if (view.kind !== 'answering') return;
    saveDraft(view.intento.intentoId, { respuestas: view.respuestas, indice: view.indice });
  }, [view]);

  /** Marca o desmarca una opción (en `grupos`, dentro de `grupoId`). */
  const elegir = useCallback(
    (preguntaId: string, opcionId: string, grupoId?: string) => dispatch({ tipo: 'elegir', preguntaId, opcionId, grupoId }),
    [],
  );
  /** Pregunta abierta: el texto escrito. */
  const escribir = useCallback((preguntaId: string, texto: string) => dispatch({ tipo: 'escribir', preguntaId, texto }), []);
  const irA = useCallback((indice: number | null) => dispatch({ tipo: 'irA', indice }), []);

  const enviar = useCallback(async () => {
    if (view.kind !== 'answering' || view.submitting) return;
    const { intento, respuestas } = view;
    dispatch({ tipo: 'enviando' });
    const result = await enviarRespuestas(api, {
      intentoId: intento.intentoId,
      respuestas: intento.preguntas.map((p) => aPayload(p, respuestas[p.id])),
    });
    if (result.ok) {
      clearDraft(intento.intentoId);
      dispatch({ tipo: 'resultado', resultado: result.data });
      onResultadoRef.current?.(result.data);
      return;
    }
    if (result.status === 401) return redirigir(hrefs.login);
    if (result.codigo === 'intento_cerrado') {
      // Ya se calificó (p. ej. doble envío): se recarga el estado real desde el servidor.
      clearDraft(intento.intentoId);
      void cargar();
      return;
    }
    dispatch({ tipo: 'errorEnvio', message: mensajeDeError(result, { respaldo: texts.submitError }) });
  }, [api, view, cargar, redirigir, hrefs.login, texts.submitError]);

  return { view, cargar, elegir, escribir, irA, enviar };
}
