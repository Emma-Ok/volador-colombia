import { useEffect, useState, type ReactNode } from 'react';
import { canEmbedPdf } from '@core/lib/device';
import { Button } from '@core/ui/atoms/Button';
import type { MediaItem } from '@modules/sst/domain/types';

/** Por qué no se muestra un PDF incrustado. */
export type PdfFallbackReason = 'placeholder' | 'unsupported' | 'failed';

export interface EmbedFrameProps {
  readonly kind?: 'embed';
  readonly media: MediaItem;
  readonly fallbackHint: string;
  /** Si se define, añade un botón outline para abrir en pestaña nueva (algunos proveedores bloquean el embed). */
  readonly openExternalLabel?: string;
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

/**
 * Visor incrustado dentro del panel de detalle, del drawer o del diálogo.
 * `embed` (por defecto): video o presentación en 16:9. `pdf`: vista previa de un formato en 4:3, con respaldo.
 */
export function MediaFrame(props: MediaFrameProps) {
  if (props.kind === 'pdf') return <PdfFrame {...props} />;
  const { media, fallbackHint, openExternalLabel } = props;
  return (
    <div>
      <div className="aspect-video overflow-hidden rounded-lg border border-zinc-200 bg-zinc-100">
        <iframe
          key={media.id}
          src={media.embedUrl}
          title={media.title}
          allow="fullscreen"
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          className="size-full"
        />
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-zinc-500">{fallbackHint}</p>
        {openExternalLabel && (
          <Button href={media.externalUrl} external variant="outline" size="sm" icon="external" iconPosition="end">
            {openExternalLabel}
          </Button>
        )}
      </div>
    </div>
  );
}

type PdfState = { readonly kind: 'checking' } | { readonly kind: 'ready' } | { readonly kind: 'fallback'; readonly reason: PdfFallbackReason };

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
      data-slot="pdf-preview"
      data-state={state.kind === 'fallback' ? state.reason : state.kind}
      className="aspect-[4/3] overflow-hidden rounded-md border border-zinc-200 bg-zinc-50"
    >
      {state.kind === 'fallback' && renderFallback(state.reason)}
      {state.kind === 'checking' && (
        <p role="status" className="flex size-full items-center justify-center text-xs text-zinc-500">
          {loadingLabel}
        </p>
      )}
      {state.kind === 'ready' && (
        <iframe
          key={media.id}
          src={`${media.embedUrl}${PDF_VIEW_PARAMS}`}
          title={media.title}
          loading="lazy"
          onError={() => setState({ kind: 'fallback', reason: 'failed' })}
          className="size-full bg-white"
        />
      )}
    </div>
  );
}
