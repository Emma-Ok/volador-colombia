import { useCallback, useEffect, useRef, useState } from 'react';
import type { CursoDetalle, ProgresoVideo } from '@volador/shared';
import { REGLAS_PROGRESO, posicionTrasSalto, velocidadPermitida } from '@volador/shared/reglas';
import { sendHeartbeat } from '@modules/sst/services/capacitacionApi';
import { useRecorrido } from '@modules/sst/lib/recorrido';

/** Estado de la sincronización con el servidor (para el aviso discreto bajo el video). */
export type SyncState = 'ok' | 'offline' | 'unauthenticated';

/** Sin red: cada cuánto se reintenta enviar lo pendiente aunque el video esté en pausa. */
export const REINTENTO_SIN_RED_MS = 20_000;

/**
 * Lo que el seguimiento usa de un reproductor: el `<video>` nativo o el del SDK de Cloudflare Stream (misma API
 * que `HTMLMediaElement`).
 */
export interface MediaLike {
  currentTime: number;
  readonly duration: number;
  readonly paused: boolean;
  readonly ended: boolean;
  /** El SDK de Stream no lo expone: se toma como `false`. */
  readonly seeking?: boolean;
  playbackRate: number;
  defaultPlaybackRate?: number;
  play(): Promise<void> | void;
  pause(): void;
}

/** Evento de un reproductor (el sintético de React o el que arma el adaptador de Stream). */
export interface MediaEvent {
  readonly currentTarget: MediaLike;
}

/** Un salto de `currentTime` mayor que esto entre dos `timeupdate` no es reproducción continua (fue un salto). */
const MAX_CONTINUOUS_STEP_SEG = 1.5;

interface UseVideoProgressOptions {
  readonly curso: CursoDetalle;
  /** La sesión venció: la página lleva a ingresar de nuevo. */
  readonly onUnauthenticated: () => void;
}

/**
 * Reproductor con seguimiento del % visto. La verdad la calcula el servidor: aquí solo se mide la reproducción
 * real y se reporta.
 *
 * - Reanuda desde `maxPosicion` (o desde el inicio si ya lo vio completo).
 * - No deja adelantar: si un salto supera lo ya visto + 2 s, vuelve a ese punto. Retroceder sí se puede.
 * - Velocidad: nunca por encima de 1× (`velocidadPermitida`).
 * - Heartbeat cada 10 s de reproducción real y al pausar, terminar u ocultar la página. Se envían segundos
 *   enteros; el resto se acumula. Un solo envío a la vez: lo que no se aceptó (sin red, carrera, latencia) se
 *   reintenta en el siguiente.
 * - Pausa al perder la visibilidad.
 */
export function useVideoProgress({ curso, onUnauthenticated }: UseVideoProgressOptions) {
  const { api } = useRecorrido();
  const videoRef = useRef<HTMLVideoElement>(null);
  /** Reproductor externo (Cloudflare Stream); si no hay, el `<video>`. */
  const externoRef = useRef<MediaLike | null>(null);
  const media = useCallback((): MediaLike | null => externoRef.current ?? videoRef.current, []);
  const [progreso, setProgreso] = useState<ProgresoVideo>(curso.progreso);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(curso.progreso.maxPosicion);
  const [duration, setDuration] = useState(curso.duracionSeg);
  const [syncState, setSyncState] = useState<SyncState>('ok');
  const [seekBlocked, setSeekBlocked] = useState(false);
  const [videoError, setVideoError] = useState(false);
  /** Reproduciendo pero sin datos (señal lenta): el reproductor muestra "Cargando…". */
  const [cargando, setCargando] = useState(false);

  /** Punto más lejano visto (servidor o reproducción continua local). Hasta aquí (+2 s) se puede saltar. */
  const allowedMaxRef = useRef(curso.progreso.maxPosicion);
  const lastTimeRef = useRef(0);
  /** Segundos de reproducción real aún no aceptados por el servidor. */
  const pendingRef = useRef(0);
  const inFlightRef = useRef(false);
  const onUnauthenticatedRef = useRef(onUnauthenticated);
  onUnauthenticatedRef.current = onUnauthenticated;

  const flush = useCallback(async function flushPending(keepalive = false): Promise<void> {
    const video = media();
    if (!video || inFlightRef.current) return;
    const delta = Math.min(Math.floor(pendingRef.current), REGLAS_PROGRESO.deltaMaximoSeg);
    if (delta < 1) return;

    pendingRef.current -= delta;
    inFlightRef.current = true;
    const result = await sendHeartbeat(api, { cursoId: curso.id, posicion: video.currentTime, delta }, keepalive);
    inFlightRef.current = false;

    if (result.ok) {
      setProgreso(result.data);
      setSyncState('ok');
      allowedMaxRef.current = Math.max(allowedMaxRef.current, result.data.maxPosicion);
    } else if (result.status === 401) {
      setSyncState('unauthenticated');
      video.pause();
      onUnauthenticatedRef.current();
      return;
    } else {
      // Sin red, carrera con otro envío (409) o latencia (400 por tiempo transcurrido): se reintenta después.
      // Otros 400 (dato inválido) se descartan.
      const retry = result.status === 0 || result.status === 409 || result.code === 'delta_excede_tiempo_transcurrido';
      if (retry) pendingRef.current += delta;
      if (result.status === 0) setSyncState('offline');
    }

    // Lo acumulado mientras este envío estaba en curso: completa otro intervalo o se pausó.
    if (pendingRef.current >= REGLAS_PROGRESO.heartbeatCadaSeg || (video.paused && pendingRef.current >= 1 && result.ok)) {
      void flushPending(keepalive);
    }
  }, [api, curso.id, media]);

  // Al ocultar la página: pausa (lo que dispara un heartbeat) y envío que sobrevive al cierre de la pestaña.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== 'hidden') return;
      media()?.pause();
      void flush(true);
    };
    const onPageHide = () => void flush(true);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [flush, media]);

  // El aviso de "no se puede adelantar" se oculta solo.
  useEffect(() => {
    if (!seekBlocked) return;
    const id = window.setTimeout(() => setSeekBlocked(false), 4000);
    return () => window.clearTimeout(id);
  }, [seekBlocked]);

  const onLoadedMetadata = useCallback((event: MediaEvent) => {
    const video = event.currentTarget;
    const real = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : curso.duracionSeg;
    setDuration(real);
    const resumeAt = allowedMaxRef.current >= real - 1 ? 0 : allowedMaxRef.current;
    video.currentTime = resumeAt;
    lastTimeRef.current = resumeAt;
    setCurrentTime(resumeAt);
  }, [curso.duracionSeg]);

  const onTimeUpdate = useCallback((event: MediaEvent) => {
    const video = event.currentTarget;
    const t = video.currentTime;
    if (!video.seeking && !video.paused) {
      const step = t - lastTimeRef.current;
      if (step > 0 && step < MAX_CONTINUOUS_STEP_SEG) {
        pendingRef.current += step;
        // Reproducción continua desde una zona permitida: amplía lo que se puede volver a saltar.
        if (lastTimeRef.current <= allowedMaxRef.current + REGLAS_PROGRESO.toleranciaAdelantarSeg) {
          allowedMaxRef.current = Math.max(allowedMaxRef.current, t);
        }
      }
    }
    lastTimeRef.current = t;
    setCurrentTime(t);
    if (pendingRef.current >= REGLAS_PROGRESO.heartbeatCadaSeg) void flush();
  }, [flush]);

  const onSeeking = useCallback((event: MediaEvent) => {
    const video = event.currentTarget;
    const permitida = posicionTrasSalto(video.currentTime, allowedMaxRef.current);
    if (permitida !== video.currentTime) {
      video.currentTime = permitida;
      setSeekBlocked(true);
    }
    lastTimeRef.current = video.currentTime;
  }, []);

  const onSeeked = useCallback((event: MediaEvent) => {
    lastTimeRef.current = event.currentTarget.currentTime;
  }, []);

  const onRateChange = useCallback((event: MediaEvent) => {
    const video = event.currentTarget;
    const velocidad = velocidadPermitida(video.playbackRate);
    if (video.playbackRate !== velocidad) video.playbackRate = velocidad;
    if (video.defaultPlaybackRate !== undefined && video.defaultPlaybackRate > 1) video.defaultPlaybackRate = 1;
  }, []);

  const onPlay = useCallback((event: MediaEvent) => {
    lastTimeRef.current = event.currentTarget.currentTime;
    setVideoError(false);
    setPlaying(true);
  }, []);

  const onPause = useCallback(() => {
    setPlaying(false);
    setCargando(false);
    void flush();
  }, [flush]);

  const onEnded = useCallback(() => {
    setPlaying(false);
    setCargando(false);
    void flush();
  }, [flush]);

  const onError = useCallback(() => {
    setPlaying(false);
    setCargando(false);
    setVideoError(true);
  }, []);

  const onWaiting = useCallback(() => setCargando(true), []);
  const onPlaying = useCallback(() => setCargando(false), []);
  const onCanPlay = useCallback(() => setCargando(false), []);

  // Volvió la señal: se envía lo pendiente sin esperar a que el video siga (p. ej. si quedó en pausa).
  useEffect(() => {
    const onOnline = () => void flush();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [flush]);

  // Sin conexión: además del evento `online` (que no todos los celulares disparan), se reintenta cada 20 s.
  useEffect(() => {
    if (syncState !== 'offline') return;
    const id = window.setInterval(() => void flush(), REINTENTO_SIN_RED_MS);
    return () => window.clearInterval(id);
  }, [syncState, flush]);

  /** "Reintentar" tras un error del video: se limpia el aviso (el reproductor vuelve a conectar la fuente). */
  const limpiarError = useCallback(() => setVideoError(false), []);

  const togglePlay = useCallback(() => {
    const video = media();
    if (!video) return;
    if (video.paused || video.ended) {
      video.playbackRate = 1;
      void Promise.resolve(video.play()).catch(() => setPlaying(false));
    } else {
      video.pause();
    }
  }, [media]);

  /** El adaptador de Stream registra su reproductor (o `null` al desmontarse). */
  const conectarReproductor = useCallback((reproductor: MediaLike | null) => {
    externoRef.current = reproductor;
  }, []);

  return {
    videoRef,
    progreso,
    playing,
    currentTime,
    duration,
    syncState,
    seekBlocked,
    videoError,
    cargando,
    limpiarError,
    togglePlay,
    conectarReproductor,
    videoHandlers: {
      onLoadedMetadata,
      onTimeUpdate,
      onSeeking,
      onSeeked,
      onRateChange,
      onPlay,
      onPause,
      onEnded,
      onError,
      onWaiting,
      onPlaying,
      onCanPlay,
    },
  } as const;
}
