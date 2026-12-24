import type { ReactNode, Ref } from 'react';
import type { CursoDetalle } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { progressDone, progressFill, progressTrack } from '@core/ui/tokens';
import { formatClock } from '@core/lib/format';
import { Button } from '@core/ui/atoms/Button';
import { Giro } from '@core/ui/atoms/Cargando';
import { useFullscreenStage } from '@core/ui/hooks/useFullscreenStage';
import { Icon } from '@core/ui/icons/Icon';
import { Progress } from '@core/ui/primitives/progress';
import type { CapacitacionPlayerTexts } from '@modules/sst/domain/types';
import { formatPercent } from '@modules/sst/lib/capacitacion';
import { formatTemplate } from '@modules/sst/services/progress';
import { useCursoVideo, type CursoVideoEstado } from '@modules/sst/services/useCursoVideo';
import { StreamVideo } from '@modules/sst/components/capacitacion/StreamVideo';
import { sinConexionContent } from '@modules/sst/data/sinConexion.data';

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
  const estado = useCursoVideo({ curso, loginHref, onCompletado });
  const percent = formatPercent(estado.progreso.porcentaje);

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      {curso.subtitulo && <p className="text-sm text-pretty text-ink-secondary">{curso.subtitulo}</p>}
      <section aria-label={curso.titulo} className="flex flex-col gap-2">
        <Escenario curso={curso} texts={texts} estado={estado} percent={percent} />
        <AvisosVideo texts={texts} estado={estado} />
      </section>
      <TarjetaProgreso curso={curso} texts={texts} estado={estado} percent={percent} accion={accion} />
    </div>
  );
}

interface ParteProps {
  readonly curso: CursoDetalle;
  readonly texts: CapacitacionPlayerTexts;
  readonly estado: CursoVideoEstado;
}

/** Escenario del video (con pantalla completa) y los botones Reproducir / Pantalla completa. */
function Escenario({ curso, texts, estado, percent }: ParteProps & { readonly percent: string }) {
  const { stageRef, triggerRef, closeRef, mode, expanded, enter, exit } = useFullscreenStage<HTMLDivElement>();
  const { playing, togglePlay, currentTime, duration } = estado;
  const playLabel = playing ? texts.pause : texts.play;
  return (
    <>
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
        {expanded && <BotonCerrar closeRef={closeRef} onClick={exit} label={texts.exitFullscreen} />}
        <div className={cn('relative', expanded ? 'aspect-video max-h-full w-full max-w-[calc(100dvh*16/9)]' : 'aspect-video w-full')}>
          <Reproductor curso={curso} estado={estado} />
          <SuperficieReproducir texts={texts} estado={estado} playLabel={playLabel} comoBoton={expanded} />
          {!estado.enLinea && <SinSenal />}
          <span className={cn(overlayPill, 'absolute bottom-2 left-2 sm:bottom-3 sm:left-3')} aria-hidden="true">
            {formatTemplate(texts.watchedOverlay, { porcentaje: percent })}
          </span>
          <span className={cn(overlayPill, 'absolute right-2 bottom-2 sm:right-3 sm:bottom-3')} aria-hidden="true">
            {formatClock(currentTime)} / {formatClock(duration)}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button variant="outline" size="sm" icon={playing ? 'pause' : 'play'} onClick={togglePlay} disabled={!estado.enLinea}>
          {playLabel}
        </Button>
        <Button ref={triggerRef} variant="outline" size="sm" icon="maximize" aria-haspopup="dialog" onClick={() => void enter()}>
          {texts.fullscreen}
        </Button>
      </div>
    </>
  );
}

/**
 * Sin red: tapa el escenario (no se puede reproducir, adelantar ni guardar el video). El avance ya medido por el
 * servidor no se pierde; al volver la señal se sigue donde iba.
 */
function SinSenal() {
  const { titulo, mensaje } = sinConexionContent.video;
  return (
    <div
      role="status"
      data-video-sin-senal
      className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black/85 p-4 text-center text-white"
    >
      <Icon name="wifi-off" className="size-6" />
      <p className="text-base font-semibold text-balance">{titulo}</p>
      <p className="max-w-md text-sm text-pretty text-white/80">{mensaje}</p>
    </div>
  );
}

function BotonCerrar({
  closeRef,
  onClick,
  label,
}: {
  readonly closeRef: Ref<HTMLButtonElement>;
  readonly onClick: () => void;
  readonly label: string;
}) {
  return (
    <button
      ref={closeRef}
      type="button"
      onClick={onClick}
      className={cn(
        'absolute top-[max(0.75rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] z-20',
        'flex size-11 cursor-pointer items-center justify-center rounded-lg bg-white/15 text-white',
        'transition-colors hover:bg-white/25 focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:outline-none',
      )}
    >
      <Icon name="x" label={label} className="size-5" />
    </button>
  );
}

/** Iframe de Stream (sin código de cliente) o el `<video>` propio (archivo o HLS). */
function Reproductor({ curso, estado }: Omit<ParteProps, 'texts'>) {
  const { intento, videoRef, videoHandlers, conectarReproductor } = estado;
  if (curso.streamId && !curso.hlsUrl) {
    return (
      <StreamVideo key={intento} streamId={curso.streamId} title={curso.titulo} handlers={videoHandlers} conectar={conectarReproductor} />
    );
  }
  return (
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
  );
}

interface SuperficieProps extends Omit<ParteProps, 'curso'> {
  readonly playLabel: string;
  /** Pantalla completa: el botón de abajo no se ve, así que la superficie es el único control del teclado. */
  readonly comoBoton: boolean;
}

/**
 * Toda la superficie del video reproduce/pausa (objetivo táctil grande). En la página es solo un atajo para el dedo
 * o el ratón: el control con nombre y foco es el botón "Reproducir" de abajo, para no anunciarlo dos veces.
 */
function SuperficieReproducir({ texts, estado, playLabel, comoBoton }: SuperficieProps) {
  const { playing, cargando, togglePlay } = estado;
  const contenido = (
    <>
      {!playing && (
        <span className="flex size-14 items-center justify-center rounded-xl bg-black/65 text-white">
          <Icon name="play" className="size-6" />
        </span>
      )}
      {playing && cargando && (
        <span className="flex items-center gap-2 rounded-xl bg-black/65 px-3 py-2 text-sm text-white" data-video-cargando>
          <Giro tamano="md" />
          {texts.buffering}
        </span>
      )}
    </>
  );
  const clase = 'absolute inset-0 flex cursor-pointer items-center justify-center';
  if (!comoBoton) {
    return (
      <div aria-hidden="true" onClick={togglePlay} className={clase} data-video-superficie>
        {contenido}
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={togglePlay}
      aria-label={playLabel}
      aria-busy={playing && cargando ? true : undefined}
      className={cn(clase, 'focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:outline-none focus-visible:ring-inset')}
    >
      {contenido}
    </button>
  );
}

/** Texto de la línea de estado bajo el video (vacío si ya hay un aviso más visible). */
function mensajeEstado(texts: CapacitacionPlayerTexts, estado: CursoVideoEstado): string {
  if (estado.videoError || estado.syncState === 'offline') return '';
  if (estado.seekBlocked) return texts.seekBlocked;
  if (estado.syncState === 'unauthenticated') return texts.sessionExpired;
  return '';
}

/** Error del video con "Reintentar", aviso sin conexión y la línea de estado. */
function AvisosVideo({ texts, estado }: Omit<ParteProps, 'curso'>) {
  const { videoError, syncState, reintentar } = estado;
  return (
    <>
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
        {mensajeEstado(texts, estado)}
      </p>
    </>
  );
}

/** Tarjeta "Progreso del video": barra con el % que decide el servidor y el siguiente paso al completar. */
function TarjetaProgreso({ curso, texts, estado, percent, accion }: ParteProps & { readonly percent: string; readonly accion: ReactNode }) {
  const { completado, porcentaje } = estado.progreso;
  return (
    <section aria-labelledby="progreso-video-titulo" className="rounded-xl border border-line bg-surface p-4 shadow-xs">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="progreso-video-titulo" className="text-sm font-medium text-ink">
          {texts.progressLabel}
        </h2>
        <span className="font-mono text-sm text-ink tabular-nums">{percent}%</span>
      </div>
      <Progress
        value={porcentaje}
        aria-label={texts.progressLabel}
        className={cn('mt-3', progressTrack, completado ? progressDone : progressFill)}
      />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p aria-live="polite" className={cn('text-xs', completado ? 'text-success' : 'text-ink-subtle')}>
          {completado ? (
            <span className="inline-flex items-center gap-1">
              <Icon name="circle-check" className="size-4" />
              {texts.completedHint}
            </span>
          ) : (
            formatTemplate(texts.minimumHint, { minimo: curso.porcentajeMinimo })
          )}
        </p>
        {completado && accion}
      </div>
    </section>
  );
}
