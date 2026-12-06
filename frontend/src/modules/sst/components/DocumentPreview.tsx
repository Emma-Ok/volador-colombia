import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import { assertNever } from '@core/lib/assertNever';
import { absoluteUrl } from '@core/lib/url';
import { Button } from '@core/ui/atoms/Button';
import { MOTION } from '@core/ui/motion/MotionList';
import { EmptyPreview } from '@core/ui/molecules/EmptyPreview';
import type { DocumentActivity, InductionLabels, OfficeViewer } from '@modules/sst/domain/types';
import { MediaFrame, type PdfFallbackReason } from '@modules/sst/components/MediaFrame';
import { officeViewerUrls, type OfficeViewerUrls } from '@modules/sst/lib/document-file';
import { formatTemplate, previewDomId } from '@modules/sst/services/progress';

export interface PreviewToggleProps {
  readonly activity: DocumentActivity;
  readonly labels: InductionLabels;
  readonly open: boolean;
  readonly onToggle: () => void;
}

/** Botón outline que muestra u oculta la vista previa del formato. */
export function PreviewToggle({ activity, labels, open, onToggle }: PreviewToggleProps) {
  return (
    <Button
      variant="outline"
      size="sm"
      icon="eye"
      aria-expanded={open}
      aria-controls={previewDomId(activity.id)}
      onClick={onToggle}
    >
      {open ? labels.preview.hide : labels.preview.show}
    </Button>
  );
}

export interface DocumentPreviewPanelProps {
  readonly activity: DocumentActivity;
  readonly labels: InductionLabels;
  /** Visor en línea de Word/Excel (`program.documentViewer`). */
  readonly viewer: OfficeViewer;
  readonly open: boolean;
  readonly className?: string | undefined;
}

/**
 * Vista previa desplegable del formato: PDF con el visor del navegador; Word y Excel con el visor de Office.
 * El contenedor con `id` siempre existe (destino de `aria-controls`); el visor (y su iframe) solo se monta al
 * abrir y se desmonta al cerrar: no gasta datos si no se pide.
 */
export function DocumentPreviewPanel({ activity, labels, viewer, open, className }: DocumentPreviewPanelProps) {
  const reduced = useReducedMotion();
  const { preview } = labels;

  const fallback = (reason: PdfFallbackReason) => {
    switch (reason) {
      case 'placeholder':
        return <EmptyPreview title={preview.placeholderTitle} description={preview.placeholderDescription} />;
      case 'unsupported':
      case 'failed':
        return (
          <EmptyPreview
            title={preview.unavailableTitle}
            description={preview.unavailableDescription}
            action={{ label: labels.openExternal, href: activity.downloadUrl }}
          />
        );
      default:
        return assertNever(reason);
    }
  };

  return (
    <div id={previewDomId(activity.id)} className={className}>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key={activity.id}
            initial={reduced ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { height: 0, opacity: 0 }}
            transition={{ duration: reduced ? 0 : MOTION.duration, ease: MOTION.ease }}
            className="overflow-hidden"
          >
            <div className="pt-4">
              {activity.fileType === 'pdf' ? (
                <MediaFrame
                  kind="pdf"
                  media={{
                    id: activity.id,
                    title: formatTemplate(preview.frameTitle, { title: activity.title }),
                    embedUrl: activity.downloadUrl,
                    externalUrl: activity.downloadUrl,
                  }}
                  isPlaceholder={activity.isPlaceholder === true}
                  loadingLabel={preview.loading}
                  renderFallback={fallback}
                />
              ) : (
                <OfficePreview activity={activity} labels={labels} viewer={viewer} />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

type OfficeState =
  | { readonly kind: 'checking' }
  | { readonly kind: 'ready'; readonly urls: OfficeViewerUrls }
  | { readonly kind: 'published-only' }
  | { readonly kind: 'placeholder' };

/**
 * Word/Excel en el visor de Office. El visor descarga el archivo desde internet, así que siempre recibe la URL del
 * sitio publicado (`site` en `astro.config.mjs`), también cuando el portal corre en localhost o en la red local:
 * el archivo es el mismo y el visor sí alcanza ese origen. Solo si falta `site` se avisa y se ofrece la descarga.
 * En el celular, además, "Abrir en pestaña nueva" abre el visor completo (más cómodo que el recuadro).
 */
function OfficePreview({
  activity,
  labels,
  viewer,
}: {
  readonly activity: DocumentActivity;
  readonly labels: InductionLabels;
  readonly viewer: OfficeViewer;
}) {
  const { preview } = labels;
  // El estado inicial es el mismo en el servidor y en el cliente; el entorno se lee después de hidratar.
  const [state, setState] = useState<OfficeState>({ kind: 'checking' });

  useEffect(() => {
    if (activity.isPlaceholder === true) {
      setState({ kind: 'placeholder' });
      return;
    }
    const fileUrl = absoluteUrl(activity.downloadUrl, import.meta.env.SITE);
    setState(
      fileUrl === undefined
        ? { kind: 'published-only' }
        : { kind: 'ready', urls: officeViewerUrls(viewer, fileUrl) },
    );
  }, [activity.downloadUrl, activity.isPlaceholder, viewer]);

  return (
    <div>
      <div
        data-slot="document-preview"
        data-viewer="office"
        data-state={state.kind}
        className="aspect-[4/3] overflow-hidden rounded-md border border-line bg-surface-subtle"
      >
        {state.kind === 'checking' && (
          <p role="status" className="flex size-full items-center justify-center text-xs text-ink-subtle">
            {preview.loading}
          </p>
        )}
        {state.kind === 'placeholder' && (
          <EmptyPreview title={preview.placeholderTitle} description={preview.placeholderDescription} />
        )}
        {state.kind === 'published-only' && (
          <EmptyPreview
            title={preview.publishedOnlyTitle}
            description={preview.publishedOnlyDescription}
            action={{ label: labels.primaryAction.document, href: activity.downloadUrl, download: activity.downloadFileName }}
          />
        )}
        {state.kind === 'ready' && (
          <iframe
            key={activity.id}
            src={state.urls.embed}
            title={formatTemplate(preview.frameTitle, { title: activity.title })}
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            className="size-full bg-surface"
          />
        )}
      </div>
      {state.kind === 'ready' && (
        <div className="mt-2 flex justify-end desk:hidden">
          <Button href={state.urls.page} external variant="outline" size="sm" icon="external" iconPosition="end">
            {labels.openExternal}
          </Button>
        </div>
      )}
    </div>
  );
}
