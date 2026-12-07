import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { CursoDetalle } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { progressDone, progressFill, progressTrack } from '@core/ui/tokens';
import { formatClock } from '@core/lib/format';
import { Button } from '@core/ui/atoms/Button';
import { useFullscreenStage } from '@core/ui/hooks/useFullscreenStage';
import { Icon } from '@core/ui/icons/Icon';
import { Progress } from '@core/ui/primitives/progress';
import type { CapacitacionPlayerTexts } from '@modules/sst/domain/types';
import { formatPercent } from '@modules/sst/lib/capacitacion';
import { formatTemplate } from '@modules/sst/services/progress';
import { useHlsSource } from '@modules/sst/services/useHlsSource';
import { useVideoProgress } from '@modules/sst/services/useVideoProgress';
import { StreamVideo } from '@modules/sst/components/capacitacion/StreamVideo';

export interface CursoVideoProps {
  readonly curso: CursoDetalle;
  readonly texts: CapacitacionPlayerTexts;
  /** Ingreso (con regreso a esta actividad) si la sesión vence. */
  readonly loginHref: string;
  /** El servidor dio el video por completo: el recorrido vuelve a pedir el programa. */
  readonly onCompletado: () => void;
  /** Siguiente paso del recorrido ("Continuar: …"), visible al completar. */
  readonly accion?: ReactNode;
}

const overlayPill = 'pointer-events-none rounded-md bg-black/65 px-2 py-1 font-mono text-xs text-white tabular-nums';

/**
 * Actividad de video del recorrido `/sst`: reproductor propio (archivo o HLS de Stream) con overlays (% visto y tiempo), pantalla completa y
 * barra "Progreso del video". El % lo calcula el servidor con cada heartbeat; al completarse se avisa al shell
 * (que refresca el panel lateral: la actividad y su asistencia quedan completas).
 */
export function CursoVideo({ curso, texts, loginHref, onCompletado, accion }: CursoVideoProps) {
  const goToLogin = useCallback(() => {
    window.location.assign(loginHref);
  }, [loginHref]);

  const { videoRef, progreso, playing, currentTime, duration, syncState, seekBlocked, videoError, cargando, limpiarError, togglePlay, conectarReproductor, videoHandlers } =
    useVideoProgress({ curso, onUnauthenticated: goToLogin });
  /** Cada "Reintentar" monta de nuevo el reproductor (y su fuente); retoma en lo más lejano visto. */
  const [intento, setIntento] = useState(0);
  const reintentar = useCallback(() => {
    limpiarError();
    setIntento((n) => n + 1);
  }, [limpiarError]);
  // Video de Stream con código de cliente: HLS en el reproductor propio (sin barra para adelantar).
  useHlsSource(videoRef, curso.hlsUrl, videoHandlers.onError, intento);
  const { stageRef, triggerRef, closeRef, mode, expanded, enter, exit } = useFullscreenStage<HTMLDivElement>();

  // Solo la transición a completado (no un video que ya llegó completo) refresca el programa.
  const avisado = useRef(curso.progreso.completado);
  const onCompletadoRef = useRef(onCompletado);
  onCompletadoRef.current = onCompletado;
  useEffect(() => {
    if (!progreso.completado || avisado.current) return;
    avisado.current = true;
    onCompletadoRef.current();
  }, [progreso.completado]);

  const percent = formatPercent(progreso.porcentaje);
  const playLabel = playing ? texts.pause : texts.play;

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      {curso.subtitulo && <p className="text-sm text-pretty text-ink-secondary">{curso.subtitulo}</p>}

      <section aria-label={curso.titulo} className="flex flex-col gap-2">
        <div
          ref={stageRef}
          data-video-stage
          data-mode={mode}
          role={expanded ? 'dialog' : undefined}
          aria-modal={expanded ? true : undefined}
          aria-label={expanded ? `${texts.fullscreen}: ${curso.titulo}` : undefined}
          className={cn(
            'group',
            expanded
              ? 'fixed inset-0 z-[70] m-0 flex h-dvh max-h-none w-dvw max-w-none items-center justify-center overscroll-contain border-0 bg-black p-0'
              : 'relative overflow-hidden rounded-xl border border-line bg-black shadow-xs',
          )}
        >
          {expanded && (
            <button
              ref={closeRef}
              type="button"
              onClick={exit}
              className={cn(
                'absolute top-[max(0.75rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] z-20',
                'flex size-11 cursor-pointer items-center justify-center rounded-lg bg-white/15 text-white',
                'transition-colors hover:bg-white/25 focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:outline-none',
              )}
            >
              <Icon name="x" label={texts.exitFullscreen} className="size-5" />
            </button>
          )}
          <div className={cn('relative', expanded ? 'aspect-video max-h-full w-full max-w-[calc(100dvh*16/9)]' : 'aspect-video w-full')}>
            {curso.streamId && !curso.hlsUrl ? (
              <StreamVideo key={intento} streamId={curso.streamId} title={curso.titulo} handlers={videoHandlers} conectar={conectarReproductor} />
            ) : (
            <video
              key={intento}
              ref={videoRef}
              src={curso.hlsUrl ? undefined : (curso.videoUrl ?? undefined)}
              playsInline
              preload="metadata"
              disablePictureInPicture
              disableRemotePlayback
              controlsList="nodownload noplaybackrate noremoteplayback"
              onContextMenu={(event) => event.preventDefault()}
              className="size-full bg-black object-contain"
              {...videoHandlers}
            />
            )}
            {/* Toda la superficie del video reproduce/pausa (objetivo táctil grande). */}
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playLabel}
              aria-busy={playing && cargando ? true : undefined}
              className="absolute inset-0 flex cursor-pointer items-center justify-center focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:outline-none focus-visible:ring-inset"
            >
              {!playing && (
                <span className="flex size-14 items-center justify-center rounded-xl bg-black/65 text-white">
                  <Icon name="play" className="size-6" />
                </span>
              )}
              {playing && cargando && (
                <span className="flex items-center gap-2 rounded-xl bg-black/65 px-3 py-2 text-sm text-white" data-video-cargando>
                  <Icon name="loader" className="size-5 motion-safe:animate-spin" />
                  {texts.buffering}
                </span>
              )}
            </button>
            <span className={cn(overlayPill, 'absolute bottom-2 left-2 sm:bottom-3 sm:left-3')} aria-hidden="true">
              {formatTemplate(texts.watchedOverlay, { porcentaje: percent })}
            </span>
            <span className={cn(overlayPill, 'absolute right-2 bottom-2 sm:right-3 sm:bottom-3')} aria-hidden="true">
              {formatClock(currentTime)} / {formatClock(duration)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button variant="outline" size="sm" icon={playing ? 'pause' : 'play'} onClick={togglePlay}>
            {playLabel}
          </Button>
          <Button ref={triggerRef} variant="outline" size="sm" icon="maximize" aria-haspopup="dialog" onClick={() => void enter()}>
            {texts.fullscreen}
          </Button>
        </div>

        {videoError && (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-danger-line bg-danger-soft p-3 text-center" role="alert">
            <p className="text-sm font-medium text-ink">{texts.videoError}</p>
            <Button variant="outline" icon="refresh" onClick={reintentar} data-video-reintentar>
              {texts.retry}
            </Button>
          </div>
        )}
        {!videoError && syncState === 'offline' && (
          <p
            role="status"
            className="flex items-start justify-center gap-2 rounded-lg border border-warning-line bg-warning-soft px-3 py-2 text-sm font-medium text-warning"
            data-video-sin-red
          >
            <Icon name="wifi-off" className="mt-0.5 size-4 shrink-0" />
            {texts.syncError}
          </p>
        )}
        <p role="status" className="min-h-5 text-center text-xs text-ink-subtle">
          {videoError || syncState === 'offline'
            ? ''
            : seekBlocked
              ? texts.seekBlocked
              : syncState === 'unauthenticated'
                ? texts.sessionExpired
                : ''}
        </p>
      </section>

      <section aria-labelledby="progreso-video-titulo" className="rounded-xl border border-line bg-surface p-4 shadow-xs">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="progreso-video-titulo" className="text-sm font-medium text-ink">
            {texts.progressLabel}
          </h2>
          <span className="font-mono text-sm text-ink tabular-nums">{percent}%</span>
        </div>
        <Progress
          value={progreso.porcentaje}
          aria-label={texts.progressLabel}
          className={cn('mt-3', progressTrack, progreso.completado ? progressDone : progressFill)}
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p aria-live="polite" className={cn('text-xs', progreso.completado ? 'text-success' : 'text-ink-subtle')}>
            {progreso.completado ? (
              <span className="inline-flex items-center gap-1">
                <Icon name="circle-check" className="size-4" />
                {texts.completedHint}
              </span>
            ) : (
              formatTemplate(texts.minimumHint, { minimo: curso.porcentajeMinimo })
            )}
          </p>
          {progreso.completado && accion}
        </div>
      </section>
    </div>
  );
}
