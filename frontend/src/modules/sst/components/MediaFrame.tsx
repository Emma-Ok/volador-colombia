import { useEffect, useState, type ReactNode } from 'react';
import { cn } from '@core/lib/cn';
import { canEmbedPdf } from '@core/lib/device';
import { Button } from '@core/ui/atoms/Button';
import { Cargando } from '@core/ui/atoms/Cargando';
import { useFullscreenStage } from '@core/ui/hooks/useFullscreenStage';
import { Icon } from '@core/ui/icons/Icon';
import { focusRing } from '@core/ui/tokens';
import type { MediaItem, VideoFrameLabels } from '@modules/sst/domain/types';

/** Por qué no se muestra un PDF incrustado. */
export type PdfFallbackReason = 'placeholder' | 'unsupported' | 'failed';

export interface EmbedFrameProps {
  readonly kind?: 'embed';
  readonly media: MediaItem;
  readonly fallbackHint: string;
  /** Si se define, añade un botón outline para abrir en pestaña nueva (algunos proveedores bloquean el embed). */
  readonly openExternalLabel?: string;
  /**
   * Video: debajo, "Pantalla completa" (sin salir del portal) y, como respaldo secundario, el enlace al proveedor
   * ("¿No carga? Abrir en Drive"). Reemplaza al aviso y al botón de pestaña nueva.
   */
  readonly video?: VideoFrameLabels | undefined;
}

export interface PdfFrameProps {
  readonly kind: 'pdf';
  /** `embedUrl`: URL del PDF (se le añaden los parámetros del visor). */
  readonly media: MediaItem;
  /** El PDF aún es un marcador: no se pide nada a la red. */
  readonly isPlaceholder: boolean;
  readonly loadingLabel: string;
  readonly renderFallback: (reason: PdfFallbackReason) => ReactNode;
}

export type MediaFrameProps = EmbedFrameProps | PdfFrameProps;

/** `allow` del iframe del proveedor: reproducción, su propio botón de pantalla completa e imagen en imagen. */
const EMBED_ALLOW = 'autoplay; fullscreen; picture-in-picture';

/**
 * Visor incrustado dentro del panel de detalle, del drawer o del diálogo.
 * `embed` (por defecto): video o presentación en 16:9. `pdf`: vista previa de un formato en 4:3, con respaldo.
 */
export function MediaFrame(props: MediaFrameProps) {
  if (props.kind === 'pdf') return <PdfFrame {...props} />;
  if (props.video) return <VideoStage media={props.media} labels={props.video} />;
  const { media, fallbackHint, openExternalLabel } = props;
  return (
    <div>
      <div className="aspect-video overflow-hidden rounded-lg border border-line bg-surface-muted">
        <iframe
          key={media.id}
          src={media.embedUrl}
          title={media.title}
          allow={EMBED_ALLOW}
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          className="size-full"
        />
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-ink-subtle">{fallbackHint}</p>
        {openExternalLabel && (
          <Button href={media.externalUrl} external variant="outline" size="sm" icon="external" iconPosition="end">
            {openExternalLabel}
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * Video con pantalla completa propia. El iframe nunca cambia de lugar en el DOM (se recargaría): lo que cambia es
 * el escenario que lo envuelve, que pasa de la tarjeta 16:9 a una capa negra con el video centrado (máx. 16:9).
 */
function VideoStage({ media, labels }: { readonly media: MediaItem; readonly labels: VideoFrameLabels }) {
  const { stageRef, triggerRef, closeRef, mode, expanded, enter, exit } = useFullscreenStage<HTMLDivElement>();
  const [iframe, setIframe] = useState<HTMLIFrameElement | null>(null);

  return (
    <div>
      <div
        ref={stageRef}
        data-video-stage
        data-mode={mode}
        // vaul: arrastrar sobre el video no mueve la hoja que lo contiene.
        data-vaul-no-drag
        role={expanded ? 'dialog' : undefined}
        aria-modal={expanded ? true : undefined}
        aria-label={expanded ? `${labels.fullscreen}: ${media.title}` : undefined}
        className={cn(
          expanded
            ? 'fixed inset-0 z-[70] m-0 flex h-dvh max-h-none w-dvw max-w-none items-center justify-center overscroll-contain border-0 bg-black p-0'
            : 'relative aspect-video overflow-hidden rounded-lg border border-line bg-surface-muted',
        )}
      >
        {/* Guardas de foco: con la capa abierta, Tab recorre solo la X y el video. */}
        {expanded && <span tabIndex={0} data-focus-guard onFocus={() => iframe?.focus()} />}
        {expanded && (
          <button
            ref={closeRef}
            type="button"
            onClick={exit}
            className={cn(
              'absolute top-[max(0.75rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] z-10',
              'flex size-11 cursor-pointer items-center justify-center rounded-lg bg-white/15 text-white',
              'transition-colors hover:bg-white/25 focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:outline-none',
            )}
          >
            <Icon name="x" label={labels.exitFullscreen} className="size-5" />
          </button>
        )}
        <div className={expanded ? 'aspect-video max-h-full w-full max-w-[calc(100dvh*16/9)]' : 'size-full'}>
          <iframe
            ref={setIframe}
            key={media.id}
            src={media.embedUrl}
            title={media.title}
            allow={EMBED_ALLOW}
            allowFullScreen
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            className="size-full"
          />
        </div>
        {expanded && <span tabIndex={0} data-focus-guard onFocus={() => closeRef.current?.focus()} />}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Button ref={triggerRef} variant="outline" size="sm" icon="maximize" aria-haspopup="dialog" onClick={() => void enter()}>
          {labels.fullscreen}
        </Button>
        <a
          href={media.externalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            'inline-flex min-h-11 items-center gap-1 rounded-md text-xs text-ink-subtle underline-offset-4 hover:text-ink hover:underline desk:min-h-8',
            focusRing,
          )}
        >
          {labels.openInProvider}
          <Icon name="external" className="size-3.5" />
        </a>
      </div>
    </div>
  );
}

type PdfState =
  { readonly kind: 'checking' } | { readonly kind: 'ready' } | { readonly kind: 'fallback'; readonly reason: PdfFallbackReason };

/** Parámetros del visor de PDF del navegador: sin barra y ajustado al ancho. */
const PDF_VIEW_PARAMS = '#toolbar=0&view=FitH';

function initialState(isPlaceholder: boolean): PdfState {
  return isPlaceholder ? { kind: 'fallback', reason: 'placeholder' } : { kind: 'checking' };
}

/**
 * Se monta solo al abrir la vista previa (nunca antes: no gasta datos).
 * Antes de montar el iframe confirma, con una petición HEAD de pocos bytes, que el PDF del propio sitio existe:
 * un iframe no avisa de un 404. Móviles sin visor embebido (iOS/Android) van directo al respaldo.
 */
function PdfFrame({ media, isPlaceholder, loadingLabel, renderFallback }: PdfFrameProps) {
  const [state, setState] = useState<PdfState>(() => initialState(isPlaceholder));

  useEffect(() => {
    if (isPlaceholder) {
      setState({ kind: 'fallback', reason: 'placeholder' });
      return;
    }
    const env = {
      userAgent: navigator.userAgent,
      maxTouchPoints: navigator.maxTouchPoints,
      pdfViewerEnabled: navigator.pdfViewerEnabled,
    };
    if (!canEmbedPdf(env)) {
      setState({ kind: 'fallback', reason: 'unsupported' });
      return;
    }
    const url = new URL(media.embedUrl, window.location.href);
    if (url.origin !== window.location.origin) {
      setState({ kind: 'ready' });
      return;
    }
    setState({ kind: 'checking' });
    const controller = new AbortController();
    fetch(url, { method: 'HEAD', signal: controller.signal, cache: 'no-cache' })
      .then((res) => {
        const isPdf = (res.headers.get('content-type') ?? '').includes('pdf');
        setState(res.ok && isPdf ? { kind: 'ready' } : { kind: 'fallback', reason: 'failed' });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ kind: 'fallback', reason: 'failed' });
      });
    return () => controller.abort();
  }, [media.embedUrl, isPlaceholder]);

  return (
    <div
      data-slot="document-preview"
      data-viewer="pdf"
      data-state={state.kind === 'fallback' ? state.reason : state.kind}
      className="aspect-[4/3] overflow-hidden rounded-md border border-line bg-surface-subtle"
    >
      {state.kind === 'fallback' && renderFallback(state.reason)}
      {state.kind === 'checking' && (
        <div className="flex size-full items-center justify-center">
          <Cargando tamano="sm" conTexto etiqueta={loadingLabel} className="text-xs" />
        </div>
      )}
      {state.kind === 'ready' && (
        <iframe
          key={media.id}
          src={`${media.embedUrl}${PDF_VIEW_PARAMS}`}
          title={media.title}
          loading="lazy"
          onError={() => setState({ kind: 'fallback', reason: 'failed' })}
          className="size-full bg-surface"
        />
      )}
    </div>
  );
}
