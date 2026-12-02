import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { assertNever } from '@core/lib/assertNever';
import { Button } from '@core/ui/atoms/Button';
import { MOTION } from '@core/ui/motion/MotionList';
import { EmptyPreview } from '@core/ui/molecules/EmptyPreview';
import type { DocumentActivity, InductionLabels } from '@modules/sst/domain/types';
import { MediaFrame, type PdfFallbackReason } from '@modules/sst/components/MediaFrame';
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
  readonly open: boolean;
  readonly className?: string | undefined;
}

/**
 * Vista previa desplegable del PDF del formato. El contenedor con `id` siempre existe (destino de
 * `aria-controls`); el visor (y su iframe) solo se monta al abrir y se desmonta al cerrar.
 */
export function DocumentPreviewPanel({ activity, labels, open, className }: DocumentPreviewPanelProps) {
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
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
