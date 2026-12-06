import type { ActividadEnlace, ActividadFormato } from '@volador/shared';
import { useState, type ReactNode } from 'react';
import { cn } from '@core/lib/cn';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { Icon, type IconName } from '@core/ui/icons/Icon';
import { cardSurface } from '@core/ui/tokens';
import type { InduccionContent } from '@modules/sst/domain/types';
import { ActivityFacts } from '@modules/sst/components/ActivityFacts';
import { DocumentPreviewPanel, PreviewToggle } from '@modules/sst/components/DocumentPreview';
import { TaskActions, TaskDetailBody } from '@modules/sst/components/TaskDetail';
import { aDocumento, fechaCorta } from '@modules/sst/lib/programa';
import { formatTemplate } from '@modules/sst/services/progress';

/**
 * Paneles del detalle de una actividad que no traen su propio componente (los formatos reutilizan las piezas de la
 * inducción original; video, evaluación y peligros usan los de la capacitación).
 */

export interface FormatoPanelProps {
  readonly actividad: ActividadFormato;
  readonly content: InduccionContent;
  readonly completadaAt: string | null;
  readonly busy: boolean;
  readonly onConfirm: () => void;
}

/** Formato: descripción, aviso de firma, "Descargar formato" + "Vista previa" + "Marcar como firmado" y ficha. */
export function FormatoPanel({ actividad, content, completadaAt, busy, onConfirm }: FormatoPanelProps) {
  const { labels } = content;
  const doc = aDocumento(actividad);
  const [previewOpen, setPreviewOpen] = useState(false);
  const completedNote = completadaAt ? formatTemplate(content.programa.completedOn, { fecha: fechaCorta(completadaAt) }) : undefined;
  const toggle = <PreviewToggle activity={doc} labels={labels} open={previewOpen} onToggle={() => setPreviewOpen((o) => !o)} />;
  return (
    <section aria-label={labels.detailRegionLabel} className={cn(cardSurface, 'p-4 sm:p-6 desk:p-8')}>
      <TaskDetailBody activity={doc} labels={labels} formReturned={false} />
      <div className="mt-6 border-t border-line-soft pt-6">
        {/* Móvil: acciones apiladas (descargar y confirmar); escritorio: en fila con la vista previa. */}
        <div className="desk:hidden">
          <TaskActions
            activity={doc}
            labels={labels}
            completed={completadaAt !== null}
            busy={busy}
            onConfirm={onConfirm}
            onOpenForm={() => undefined}
            layout="stacked"
            completedNote={completedNote}
          />
          <div className="mt-4">{toggle}</div>
        </div>
        <div className="hidden desk:block">
          <TaskActions
            activity={doc}
            labels={labels}
            completed={completadaAt !== null}
            busy={busy}
            onConfirm={onConfirm}
            onOpenForm={() => undefined}
            layout="inline"
            secondary={toggle}
            completedNote={completedNote}
          />
        </div>
      </div>
      <DocumentPreviewPanel activity={doc} labels={labels} viewer={content.documentViewer} open={previewOpen} />
      <ActivityFacts activity={doc} defaults={content.metaDefaults} labels={labels.meta} className="mt-6 border-t border-line-soft pt-5" />
    </section>
  );
}

export interface EnlacePanelProps {
  readonly actividad: ActividadEnlace;
  readonly content: InduccionContent;
  readonly completadaAt: string | null;
  readonly busy: boolean;
  readonly onConfirm: () => void;
}

/** Enlace de lectura: abrir en pestaña nueva y marcar como leído. */
export function EnlacePanel({ actividad, content, completadaAt, busy, onConfirm }: EnlacePanelProps) {
  const texts = content.programa;
  return (
    <section aria-label={content.labels.detailRegionLabel} className={cn(cardSurface, 'flex flex-col gap-5 p-4 sm:p-6 desk:p-8')}>
      {actividad.descripcion && <p className="text-sm text-ink-secondary">{actividad.descripcion}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button href={actividad.config.url} external icon="external" iconPosition="end" size="lg">
          {texts.enlaceOpen}
        </Button>
        {completadaAt ? (
          <span data-completed-badge>
            <Badge variant="success" className="h-7 px-2.5 text-sm">
              <Icon name="check" className="size-3.5" />
              {formatTemplate(texts.completedOn, { fecha: fechaCorta(completadaAt) })}
            </Badge>
          </span>
        ) : (
          <Button variant="outline" size="lg" icon="check" disabled={busy} onClick={onConfirm}>
            {texts.enlaceConfirm}
          </Button>
        )}
      </div>
    </section>
  );
}

export interface EstadoCardProps {
  readonly icon: IconName;
  readonly tone: 'success' | 'neutral' | 'locked';
  readonly title: string;
  readonly message?: string | undefined;
  readonly children?: ReactNode;
}

const toneClass: Readonly<Record<EstadoCardProps['tone'], string>> = {
  success: 'border-success-line bg-success-soft text-success',
  neutral: 'border-line bg-surface-subtle text-ink-secondary',
  locked: 'border-line bg-surface-subtle text-ink-subtle',
};

/** Tarjeta de un solo mensaje: asistencias, actividades bloqueadas o ya completas, certificado pendiente. */
export function EstadoCard({ icon, tone, title, message, children }: EstadoCardProps) {
  return (
    <section className={cn(cardSurface, 'flex min-w-0 flex-col items-start gap-4 p-4 sm:p-6 desk:p-8')} data-estado-card={tone}>
      <span className={cn('flex size-9 items-center justify-center rounded-lg border', toneClass[tone])}>
        <Icon name={icon} className="size-5" />
      </span>
      <div className="flex flex-col gap-1.5">
        <h2 className="text-lg font-semibold text-balance text-ink">{title}</h2>
        {message && <p className="text-sm text-pretty text-ink-secondary">{message}</p>}
      </div>
      {children && <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">{children}</div>}
    </section>
  );
}
