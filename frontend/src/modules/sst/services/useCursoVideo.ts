import { useCallback, useEffect, useRef, useState } from 'react';
import type { CursoDetalle } from '@volador/shared';
import { useEnLinea } from '@core/pwa/useEnLinea';
import { useHlsSource } from '@modules/sst/services/useHlsSource';
import { useVideoProgress } from '@modules/sst/services/useVideoProgress';

interface UseCursoVideoOptions {
  readonly curso: CursoDetalle;
  /** Ingreso (con regreso a esta actividad) si la sesión vence. */
  readonly loginHref: string;
  /** El servidor dio el video por completo (solo en la transición, no si ya llegó completo). */
  readonly onCompletado: () => void;
}

/**
 * Lógica de la actividad de video: progreso medido por el servidor, fuente HLS, reintento (cada "Reintentar" monta
 * de nuevo el reproductor y retoma en lo más lejano visto), pausa sin red y aviso al shell al completarse.
 */
export function useCursoVideo({ curso, loginHref, onCompletado }: UseCursoVideoOptions) {
  const goToLogin = useCallback(() => {
    window.location.assign(loginHref);
  }, [loginHref]);

  const video = useVideoProgress({ curso, onUnauthenticated: goToLogin });
  const { limpiarError, videoRef, videoHandlers } = video;
  const [intento, setIntento] = useState(0);
  const reintentar = useCallback(() => {
    limpiarError();
    setIntento((n) => n + 1);
  }, [limpiarError]);
  // Video de Stream con código de cliente: HLS en el reproductor propio (sin barra para adelantar).
  useHlsSource(videoRef, curso.hlsUrl, videoHandlers.onError, intento);

  // Solo la transición a completado (no un video que ya llegó completo) refresca el programa.
  const avisado = useRef(curso.progreso.completado);
  const onCompletadoRef = useRef(onCompletado);
  onCompletadoRef.current = onCompletado;
  useEffect(() => {
    if (!video.progreso.completado || avisado.current) return;
    avisado.current = true;
    onCompletadoRef.current();
  }, [video.progreso.completado]);

  // Sin red el video se pausa (no se guarda en el celular ni se puede adelantar): el escenario muestra el aviso.
  const enLinea = useEnLinea();
  useEffect(() => {
    if (!enLinea) videoRef.current?.pause();
  }, [enLinea, videoRef]);

  return { ...video, intento, reintentar, enLinea };
}

export type CursoVideoEstado = ReturnType<typeof useCursoVideo>;
