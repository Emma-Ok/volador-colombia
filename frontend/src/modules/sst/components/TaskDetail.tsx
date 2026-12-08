import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cn } from '@core/lib/cn';
import { assertNever } from '@core/lib/assertNever';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { Icon, type IconName } from '@core/ui/icons/Icon';
import type { Activity, DocumentFileType, InductionLabels } from '@modules/sst/domain/types';
import { MediaFrame } from '@modules/sst/components/MediaFrame';
import { documentFileLabel } from '@modules/sst/lib/document-file';

const fileTypeIcon: Readonly<Record<DocumentFileType, IconName>> = {
  pdf: 'file-pdf',
  docx: 'file-text',
  xlsx: 'file-spreadsheet',
};

/**
 * Detecta el regreso al portal tras abrir el formulario en otra pestaña, para recordar confirmar el envío.
 * Se reinicia al cambiar de actividad.
 */
export function useFormReturn(activityId: string | undefined) {
  const [returned, setReturned] = useState(false);
  const awaiting = useRef(false);
  const left = useRef(false);

  useEffect(() => {
    setReturned(false);
    awaiting.current = false;
    left.current = false;
  }, [activityId]);

  useEffect(() => {
    const onLeave = () => {
      if (awaiting.current) left.current = true;
    };
    const onReturn = () => {
      if (document.visibilityState !== 'visible') {
        onLeave();
        return;
      }
      if (awaiting.current && left.current) {
        awaiting.current = false;
        left.current = false;
        setReturned(true);
      }
    };
    window.addEventListener('blur', onLeave);
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('blur', onLeave);
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, []);

  const arm = useCallback(() => {
    awaiting.current = true;
    left.current = false;
  }, []);

  return { returned, arm };
}

export interface TaskDetailBodyProps {
  readonly activity: Activity;
  readonly labels: InductionLabels;
  readonly formReturned: boolean;
}

/** Contenido de una tarea según su `kind`: descripción, aviso de firma, visor 16:9 o explicación del formulario. */
export function TaskDetailBody({ activity, labels, formReturned }: TaskDetailBodyProps) {
  const description = activity.description && <p className="text-sm text-ink-secondary">{activity.description}</p>;
  switch (activity.kind) {
    case 'document':
      return (
        <div className="flex flex-col gap-4">
          {description}
          {activity.requiresSignature && (
            <p className="flex items-start gap-2 rounded-lg border border-warning-line bg-warning-soft px-3 py-2.5 text-sm text-warning">
              <Icon name="alert" className="mt-0.5 text-warning-graphic" />
              {labels.signatureNotice}
            </p>
          )}
        </div>
      );
    case 'video':
    case 'presentation':
      return (
        <div className="flex flex-col gap-4">
          {description}
          <MediaFrame
            media={{ id: activity.id, title: activity.title, embedUrl: activity.embedUrl, externalUrl: activity.externalUrl }}
            fallbackHint={labels.embedFallbackHint}
            video={activity.kind === 'video' ? labels.video : undefined}
          />
        </div>
      );
    case 'form':
      return (
        <div className="flex flex-col gap-4">
          {description}
          <p className="text-sm text-ink-secondary">{labels.formExplanation}</p>
          {formReturned && (
            <p role="status" className="rounded-lg border border-line bg-surface-subtle px-3 py-2.5 text-sm font-medium text-ink">
              {labels.formReturnPrompt}
            </p>
          )}
        </div>
      );
    default:
      return assertNever(activity);
  }
}

export interface TaskActionsProps {
  readonly activity: Activity;
  readonly labels: InductionLabels;
  readonly completed: boolean;
  /** Guardando la confirmación en el servidor. */
  readonly busy: boolean;
  readonly onConfirm: (id: string) => void;
  /** Se llama al abrir el formulario (para detectar el regreso). */
  readonly onOpenForm: () => void;
  /** `inline`: fila (panel de escritorio). `stacked`: ancho completo. */
  readonly layout: 'inline' | 'stacked';
  /** Botón secundario junto a la acción principal (p. ej. "Vista previa" de un formato). */
  readonly secondary?: ReactNode;
  /** Texto bajo el badge "Completado" (p. ej. la fecha). */
  readonly completedNote?: string | undefined;
}

/**
 * Acciones de la tarea: primaria (zinc-900) + confirmación outline; completada → badge success (la confirmación
 * queda en el servidor y no se deshace desde aquí).
 */
export function TaskActions({
  activity,
  labels,
  completed,
  busy,
  onConfirm,
  onOpenForm,
  layout,
  secondary,
  completedNote,
}: TaskActionsProps) {
  const stacked = layout === 'stacked';
  const fileMetaId = useId();
  const primary = (() => {
    switch (activity.kind) {
      case 'document':
        return (
          <>
            <Button
              href={activity.downloadUrl}
              download={activity.downloadFileName}
              icon="download"
              size="lg"
              fullWidth={stacked}
              aria-describedby={fileMetaId}
            >
              {labels.primaryAction.document}
            </Button>
            <span
              id={fileMetaId}
              data-file-meta
              className={cn('inline-flex items-center gap-1.5 text-xs text-ink-subtle', stacked && 'self-center')}
            >
              <Icon name={fileTypeIcon[activity.fileType]} />
              {documentFileLabel(activity, labels.fileTypes)}
            </span>
          </>
        );
      case 'video':
        return null;
      case 'presentation':
        return (
          <Button href={activity.externalUrl} external icon="external" iconPosition="end" size="lg" fullWidth={stacked}>
            {labels.primaryAction.presentation}
          </Button>
        );
      case 'form':
        return (
          <Button href={activity.formUrl} external icon="external" iconPosition="end" size="lg" fullWidth={stacked} onClick={onOpenForm}>
            {labels.primaryAction.form}
          </Button>
        );
      default:
        return assertNever(activity);
    }
  })();

  return (
    <div className={cn('flex gap-2', stacked ? 'flex-col' : 'flex-wrap items-center')}>
      {primary}
      {secondary}
      {completed ? (
        <CompletedBadge label={labels.completedBadge} note={completedNote} centered={stacked} />
      ) : (
        <Button
          variant={primary === null ? 'primary' : 'outline'}
          size="lg"
          icon="check"
          disabled={busy}
          aria-disabled={busy}
          fullWidth={stacked}
          onClick={() => onConfirm(activity.id)}
        >
          {labels.confirm[activity.kind]}
        </Button>
      )}
    </div>
  );
}

/** Insignia "Completado" con la nota opcional (centrada en la disposición apilada). */
function CompletedBadge({ label, note, centered }: { readonly label: string; readonly note: ReactNode; readonly centered: boolean }) {
  return (
    <div className={cn('flex flex-wrap items-center gap-2', centered && 'justify-center')}>
      <Badge variant="success" className="h-7 px-2.5 text-sm" data-completed-badge>
        <Icon name="check" className="size-3.5" />
        {label}
      </Badge>
      {note && <span className="text-xs text-ink-subtle">{note}</span>}
    </div>
  );
}
