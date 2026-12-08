import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import type { ActivityNavLabels } from '@modules/sst/domain/types';
import { formatTemplate } from '@modules/sst/services/progress';

/** Vecina en el recorrido: título y página de su detalle. */
export interface NavTarget {
  readonly title: string;
  readonly href: string;
}

export interface ActivityNavProps {
  readonly labels: ActivityNavLabels;
  /** Posición 0-based y total del recorrido. */
  readonly index: number;
  readonly total: number;
  readonly prev: NavTarget | undefined;
  readonly next: NavTarget | undefined;
  /** En la última actividad, "Siguiente" lleva al certificado (si ya está disponible). */
  readonly finishHref?: string | undefined;
  /** Sin títulos vecinos (en móvil nunca se muestran). */
  readonly compact?: boolean;
  readonly className?: string | undefined;
}

/** Barra Anterior / posición / Siguiente del detalle (enlaces). Deshabilitada en los extremos. */
export function ActivityNav({ labels, index, total, prev, next, finishHref, compact = false, className }: ActivityNavProps) {
  const position = formatTemplate(labels.positionTemplate, { index: index + 1, total });
  const nextButton = <BotonSiguiente labels={labels} next={next} finishHref={finishHref} />;

  return (
    <nav
      aria-label={labels.regionLabel}
      data-activity-nav
      className={cn('grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-3', className)}
    >
      <div className="flex min-w-0 flex-col items-start gap-1">
        {prev ? (
          <Button href={prev.href} variant="outline" size="sm" icon="arrow-left" aria-keyshortcuts="ArrowLeft K" data-nav-prev>
            {labels.previous}
          </Button>
        ) : (
          <Button variant="outline" size="sm" icon="arrow-left" disabled>
            {labels.previous}
          </Button>
        )}
        {!compact && prev && <span className="hidden max-w-full truncate text-xs text-ink-subtle desk:block">{prev.title}</span>}
      </div>
      <span className="flex h-11 items-center font-mono text-xs text-ink-subtle tabular-nums desk:h-8" data-activity-position>
        {position}
      </span>
      <div className="flex min-w-0 flex-col items-end gap-1">
        {nextButton}
        {!compact && next && <span className="hidden max-w-full truncate text-right text-xs text-ink-subtle desk:block">{next.title}</span>}
      </div>
    </nav>
  );
}

/** Siguiente actividad, "Finalizar" (al certificado) o Siguiente deshabilitado. */
function BotonSiguiente({ labels, next, finishHref }: Pick<ActivityNavProps, 'labels' | 'next' | 'finishHref'>) {
  if (next) {
    return (
      <Button
        href={next.href}
        variant="outline"
        size="sm"
        icon="arrow-right"
        iconPosition="end"
        aria-keyshortcuts="ArrowRight J"
        data-nav-next
      >
        {labels.next}
      </Button>
    );
  }
  if (finishHref) {
    return (
      <Button href={finishHref} variant="primary" size="sm" icon="badge-check" iconPosition="end" data-nav-next>
        {labels.finish}
      </Button>
    );
  }
  return (
    <Button variant="outline" size="sm" icon="arrow-right" iconPosition="end" disabled>
      {labels.next}
    </Button>
  );
}
