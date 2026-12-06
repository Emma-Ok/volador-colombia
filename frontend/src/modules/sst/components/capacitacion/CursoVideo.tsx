import { useCallback, useEffect, useState } from 'react';
import type { CursoDetalle, EstadoCurso } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { formatClock } from '@core/lib/format';
import { Button } from '@core/ui/atoms/Button';
import { useFullscreenStage } from '@core/ui/hooks/useFullscreenStage';
import { Icon } from '@core/ui/icons/Icon';
import { Progress } from '@core/ui/primitives/progress';
import type { CapacitacionContent } from '@modules/sst/domain/types';
import { CapacitacionStepper } from '@modules/sst/components/capacitacion/CapacitacionStepper';
import {
  certificadoHref,
  cursoHref,
  evaluacionHref,
  peligrosHref,
  formatPercent,
  ingresarHref,
  stepHrefs,
  stepStates,
} from '@modules/sst/lib/capacitacion';
import { fetchEstado, logout } from '@modules/sst/services/capacitacionApi';
import { formatTemplate } from '@modules/sst/services/progress';
import { useVideoProgress } from '@modules/sst/services/useVideoProgress';

export interface CursoVideoProps {
  readonly curso: CursoDetalle;
  /** Estado de los 4 pasos calculado por el servidor al cargar la página. */
  readonly estadoInicial: EstadoCurso;
  readonly nombreTrabajador: string;
  readonly content: CapacitacionContent;
}

const overlayPill = 'pointer-events-none rounded-md bg-black/65 px-2 py-1 font-mono text-xs text-white tabular-nums';

/**
 * Paso 1 de la capacitación (isla raíz de `/sst/capacitacion/[cursoId]`): stepper, título, reproductor propio
 * con overlays (% visto y tiempo), pantalla completa y barra "Progreso del video". El stepper pinta el estado
 * del servidor (`GET …/estado`); al completarse el video se vuelve a pedir y aparece "Ir a la evaluación".
 */
export function CursoVideo({ curso, estadoInicial, nombreTrabajador, content }: CursoVideoProps) {
  const texts = content.player;
  const goToLogin = useCallback(() => {
    window.location.assign(ingresarHref({ next: cursoHref(curso.id) }));
  }, [curso.id]);

  const { videoRef, progreso, playing, currentTime, duration, syncState, seekBlocked, videoError, togglePlay, videoHandlers } =
    useVideoProgress({ curso, onUnauthenticated: goToLogin });
  const { stageRef, triggerRef, closeRef, mode, expanded, enter, exit } = useFullscreenStage<HTMLDivElement>();
  const [leaving, setLeaving] = useState(false);

  const [estado, setEstado] = useState(estadoInicial);

  // Al completar el video, el servidor habilita la evaluación: se refresca el estado del stepper.
  useEffect(() => {
    if (!progreso.completado || estado.video === 'completado') return;
    let vigente = true;
    void fetchEstado(curso.id).then((result) => {
      if (!vigente) return;
      setEstado((anterior) =>
        result.ok ? result.data : { ...anterior, video: 'completado', evaluacion: anterior.evaluacion === 'bloqueada' ? 'disponible' : anterior.evaluacion },
      );
    });
    return () => {
      vigente = false;
    };
  }, [progreso.completado, estado.video, curso.id]);

  const states = stepStates(estado, 'video');
  const certificadoListo = estado.certificado === 'disponible';
  // Aprobó la evaluación y falta el paso 3 (el certificado se emite al registrarlo).
  const peligrosPendiente = estado.peligros === 'disponible';
  const percent = formatPercent(progreso.porcentaje);
  const playLabel = playing ? texts.pause : texts.play;

  const onLogout = async () => {
    setLeaving(true);
    await logout();
    window.location.assign(content.routes.ingresar);
  };

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-sm text-zinc-600">{formatTemplate(texts.greeting, { nombre: nombreTrabajador })}</p>
        <Button variant="ghost" size="sm" icon="log-out" onClick={() => void onLogout()} disabled={leaving}>
          {texts.logout}
        </Button>
      </div>

      <CapacitacionStepper
        steps={content.steps}
        states={states}
        hrefs={stepHrefs(curso.id)}
        texts={texts}
      />

      <header className="text-center">
        <h1 className="text-2xl font-semibold tracking-tight text-balance text-zinc-900 sm:text-3xl">{curso.titulo}</h1>
        {curso.subtitulo && <p className="mt-2 text-base text-balance text-zinc-600">{curso.subtitulo}</p>}
      </header>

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
              : 'relative overflow-hidden rounded-xl border border-zinc-200/80 bg-black shadow-xs',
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
            <video
              ref={videoRef}
              src={curso.videoUrl}
              playsInline
              preload="metadata"
              disablePictureInPicture
              disableRemotePlayback
              controlsList="nodownload noplaybackrate noremoteplayback"
              onContextMenu={(event) => event.preventDefault()}
              className="size-full bg-black object-contain"
              {...videoHandlers}
            />
            {/* Toda la superficie del video reproduce/pausa (objetivo táctil grande). */}
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playLabel}
              className="absolute inset-0 flex cursor-pointer items-center justify-center focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:outline-none focus-visible:ring-inset"
            >
              {!playing && (
                <span className="flex size-14 items-center justify-center rounded-xl bg-black/65 text-white">
                  <Icon name="play" className="size-6" />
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

        <p role="status" className="min-h-5 text-center text-xs text-zinc-500">
          {videoError
            ? texts.videoError
            : seekBlocked
              ? texts.seekBlocked
              : syncState === 'offline'
                ? texts.syncError
                : syncState === 'unauthenticated'
                  ? texts.sessionExpired
                  : ''}
        </p>
      </section>

      <section aria-labelledby="progreso-video-titulo" className="rounded-xl border border-zinc-200/80 bg-white p-4 shadow-xs">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="progreso-video-titulo" className="text-sm font-medium text-zinc-900">
            {texts.progressLabel}
          </h2>
          <span className="font-mono text-sm text-zinc-900 tabular-nums">{percent}%</span>
        </div>
        <Progress
          value={progreso.porcentaje}
          aria-label={texts.progressLabel}
          className={cn('mt-3 h-2 bg-zinc-100', progreso.completado ? '[&>*]:bg-emerald-600' : '[&>*]:bg-zinc-900')}
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p aria-live="polite" className={cn('text-xs', progreso.completado ? 'text-emerald-700' : 'text-zinc-500')}>
            {progreso.completado ? (
              <span className="inline-flex items-center gap-1">
                <Icon name="circle-check" className="size-4" />
                {texts.completedHint}
              </span>
            ) : (
              formatTemplate(texts.minimumHint, { minimo: curso.porcentajeMinimo })
            )}
          </p>
          {certificadoListo ? (
            <Button href={certificadoHref(curso.id)} icon="badge-check">
              {texts.certificateCta}
            </Button>
          ) : peligrosPendiente ? (
            <Button href={peligrosHref(curso.id)} icon="arrow-right" iconPosition="end">
              {texts.peligrosCta}
            </Button>
          ) : (
            progreso.completado && (
              <Button href={evaluacionHref(curso.id)} icon="arrow-right" iconPosition="end">
                {texts.continueCta}
              </Button>
            )
          )}
        </div>
      </section>
    </div>
  );
}
