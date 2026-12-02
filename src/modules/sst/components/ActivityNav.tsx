import type { Ref } from 'react';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import type { Activity, ActivityNavLabels } from '@modules/sst/domain/types';
import { formatTemplate } from '@modules/sst/services/progress';

export interface ActivityNavProps {
  readonly labels: ActivityNavLabels;
  /** Posición 0-based y total del recorrido. */
  readonly index: number;
  readonly total: number;
  readonly prev: Activity | undefined;
  readonly next: Activity | undefined;
  /** En la última actividad con la inducción completa, "Siguiente" pasa a "Finalizar". */
  readonly canFinish: boolean;
  readonly onPrev: () => void;
  readonly onNext: () => void;
  readonly onFinish: () => void;
  /** `true` en el drawer móvil: fila compacta sin títulos vecinos. */
  readonly compact?: boolean;
  readonly prevRef?: Ref<HTMLButtonElement>;
  readonly nextRef?: Ref<HTMLButtonElement>;
  readonly className?: string | undefined;
}

/** Barra Anterior / posición / Siguiente del detalle. Deshabilitada en los extremos. */
export function ActivityNav({
  labels,
  index,
  total,
  prev,
  next,
  canFinish,
  onPrev,
  onNext,
  onFinish,
  compact = false,
  prevRef,
  nextRef,
  className,
}: ActivityNavProps) {
  const position = formatTemplate(labels.positionTemplate, { index: index + 1, total });
  const nextButton = next ? (
    <Button ref={nextRef} variant="outline" size="sm" icon="arrow-right" iconPosition="end" aria-keyshortcuts="ArrowRight J" onClick={onNext}>
      {labels.next}
    </Button>
  ) : canFinish ? (
    <Button ref={nextRef} variant="primary" size="sm" icon="arrow-right" iconPosition="end" onClick={onFinish}>
      {labels.finish}
    </Button>
  ) : (
    <Button ref={nextRef} variant="outline" size="sm" icon="arrow-right" iconPosition="end" disabled>
      {labels.next}
    </Button>
  );

  return (
    <nav
      aria-label={labels.regionLabel}
      data-activity-nav
      className={cn('grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-3', className)}
    >
      <div className="flex min-w-0 flex-col items-start gap-1">
        <Button
          ref={prevRef}
          variant="outline"
          size="sm"
          icon="arrow-left"
          aria-keyshortcuts="ArrowLeft K"
          disabled={!prev}
          onClick={onPrev}
        >
          {labels.previous}
        </Button>
        {!compact && prev && <span className="max-w-full truncate text-xs text-zinc-500">{prev.title}</span>}
      </div>
      <span className="flex h-11 items-center font-mono text-xs text-zinc-500 tabular-nums desk:h-8" data-activity-position>
        {position}
      </span>
      <div className="flex min-w-0 flex-col items-end gap-1">
        {nextButton}
        {!compact && next && <span className="max-w-full truncate text-right text-xs text-zinc-500">{next.title}</span>}
      </div>
    </nav>
  );
}
