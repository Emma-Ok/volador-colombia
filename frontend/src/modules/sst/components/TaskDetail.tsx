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
  const description = activity.description && <p className="text-sm text-zinc-600">{activity.description}</p>;
  switch (activity.kind) {
    case 'document':
      return (
        <div className="flex flex-col gap-4">
          {description}
          {activity.requiresSignature && (
            <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
              <Icon name="alert" className="mt-0.5 text-amber-600" />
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
          <p className="text-sm text-zinc-600">{labels.formExplanation}</p>
          {formReturned && (
            <p role="status" className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-sm font-medium text-zinc-900">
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
  readonly ready: boolean;
  readonly onToggle: (id: string) => void;
  /** Se llama al abrir el formulario (para detectar el regreso). */
  readonly onOpenForm: () => void;
  /** `inline`: fila (panel de escritorio). `stacked`: ancho completo dentro del drawer. */
  readonly layout: 'inline' | 'stacked';
  /** Botón secundario junto a la acción principal (p. ej. "Vista previa" de un formato). */
  readonly secondary?: ReactNode;
}

/**
 * Acciones de la tarea: primaria (zinc-900) + confirmación outline; completada → badge success y "Deshacer".
 * El video no tiene acción externa (se ve en el visor, con pantalla completa): su confirmación es la primaria.
 */
export function TaskActions({ activity, labels, completed, ready, onToggle, onOpenForm, layout, secondary }: TaskActionsProps) {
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
              className={cn('inline-flex items-center gap-1.5 text-xs text-zinc-500', stacked && 'self-center')}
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
      {completed && ready ? (
        <div className={cn('flex items-center gap-2', stacked && 'justify-between')}>
          <Badge variant="success" className="h-7 px-2.5 text-sm">
            <Icon name="check" className="size-3.5" />
            {labels.completedBadge}
          </Badge>
          <Button variant="ghost" size="sm" icon="undo" onClick={() => onToggle(activity.id)}>
            {labels.undo}
          </Button>
        </div>
      ) : (
        <Button
          variant={primary === null ? 'primary' : 'outline'}
          size="lg"
          icon="check"
          disabled={!ready}
          fullWidth={stacked}
          onClick={() => onToggle(activity.id)}
        >
          {labels.confirm[activity.kind]}
        </Button>
      )}
    </div>
  );
}
