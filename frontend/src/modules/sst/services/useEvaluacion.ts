import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { ResultadoIntento } from '@volador/shared';
import { enviarRespuestas, iniciarIntento } from '@modules/sst/services/capacitacionApi';
import { useRecorrido } from '@modules/sst/lib/recorrido';
import { clearDraft, loadDraft, saveDraft } from '@modules/sst/services/evaluacionDraft';
import { aPayload } from '@modules/sst/lib/evaluacion';
import { reducirEvaluacion, type EvaluacionView } from '@modules/sst/lib/evaluacionReducer';
import { mensajeDeError } from '@core/api/mensajes';
import { toast } from 'sonner';
import type { EnviarRespuestasPayload } from '@volador/shared';
import { isResultadoIntento } from '@modules/sst/lib/capacitacion';
import { sinConexionContent } from '@modules/sst/data/sinConexion.data';
import { encolarSst, olvidarRechazadoSst } from '@modules/sst/services/cola/colaSst';
import { usePendienteDe } from '@modules/sst/services/cola/usePendienteDe';

export type { EvaluacionView } from '@modules/sst/lib/evaluacionReducer';

export interface UseEvaluacionOptions {
  readonly cursoId: string;
  readonly texts: { readonly loadError: string; readonly submitError: string };
  /** Ingreso (con regreso a la evaluación) y video del curso, para los casos que exigen salir de aquí. */
  readonly hrefs: { readonly login: string; readonly video: string };
  /** Resultado calificado por el servidor (el recorrido refresca el programa). */
  readonly onResultado?: ((resultado: ResultadoIntento) => void) | undefined;
}

/** Etiqueta del envío en la cola (avisos "Se envió: …"). */
const ETIQUETA_COLA = 'Respuestas de la evaluación';
const refRespuestas = (cursoId: string) => `respuestas:${cursoId}`;

/**
 * Respuestas enviadas sin señal: esperan en la cola (una por curso). Al entregarse llega la calificación del
 * servidor (`alCalificarse`); si el intento ya estaba cerrado, se recarga el estado real (`recargar`).
 */
function useRespuestasEnCola(
  cursoId: string,
  alCalificarse: (resultado: ResultadoIntento, intentoId: string) => void,
  recargar: () => void,
) {
  const { audiencia } = useRecorrido();
  const ref = refRespuestas(cursoId);
  const enCola = usePendienteDe(ref, (desenlace) => {
    const { datos } = desenlace.pendiente;
    const intentoId = datos.tipo === 'respuestas' ? datos.payload.intentoId : '';
    if (desenlace.tipo === 'enviado' && isResultadoIntento(desenlace.data)) alCalificarse(desenlace.data, intentoId);
    else if (desenlace.tipo === 'ya_enviado') recargar();
  });
  const encolar = async (payload: EnviarRespuestasPayload) => {
    const pendiente = await encolarSst({ datos: { tipo: 'respuestas', audiencia, payload }, ref, etiqueta: ETIQUETA_COLA });
    if (pendiente) toast(sinConexionContent.encolado, { id: ref });
    return pendiente !== null;
  };
  return { enCola, encolar };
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

  const alCalificarse = useCallback((resultado: ResultadoIntento, intentoId: string) => {
    clearDraft(intentoId);
    dispatch({ tipo: 'resultado', resultado });
    onResultadoRef.current?.(resultado);
  }, []);
  const { enCola, encolar } = useRespuestasEnCola(cursoId, alCalificarse, () => void cargar());

  const enviar = useCallback(async () => {
    if (view.kind !== 'answering' || view.submitting) return;
    const { intento, respuestas } = view;
    dispatch({ tipo: 'enviando' });
    const payload = { intentoId: intento.intentoId, respuestas: intento.preguntas.map((p) => aPayload(p, respuestas[p.id])) };
    const result = await enviarRespuestas(api, payload);
    if (result.ok) {
      void olvidarRechazadoSst(refRespuestas(cursoId));
      return alCalificarse(result.data, intento.intentoId);
    }
    if (result.codigo === 'sin_red' && (await encolar(payload))) return;
    if (result.status === 401) return redirigir(hrefs.login);
    if (result.codigo === 'intento_cerrado') {
      // Ya se calificó (p. ej. doble envío): se recarga el estado real desde el servidor.
      clearDraft(intento.intentoId);
      void cargar();
      return;
    }
    dispatch({ tipo: 'errorEnvio', message: mensajeDeError(result, { respaldo: texts.submitError }) });
  }, [api, cursoId, view, cargar, redirigir, hrefs.login, texts.submitError, alCalificarse, encolar]);

  // Mientras las respuestas esperan la red, eso es lo que se ve (aunque al recargar no se pueda abrir el intento).
  const visible: EvaluacionView = enCola && view.kind !== 'result' ? { kind: 'queued' } : view;
  return { view: visible, cargar, elegir, escribir, irA, enviar };
}
