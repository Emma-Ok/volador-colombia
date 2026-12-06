import { cn } from '@core/lib/cn';
import { IconButton } from '@core/ui/atoms/IconButton';
import { ProgressRing } from '@core/ui/atoms/ProgressRing';
import type { IconName } from '@core/ui/icons/Icon';
import type { InductionProgram, QuickLink } from '@modules/sst/domain/types';
import { computeStepProgress, formatTemplate, type ProgressSummary } from '@modules/sst/services/progress';

export interface CollapsedRailProps {
  readonly program: InductionProgram;
  readonly summary: ProgressSummary;
  readonly ready: boolean;
  readonly links: readonly QuickLink[];
  readonly completedIds: readonly string[];
  readonly activeStepId: string;
  readonly onExpand: () => void;
  readonly onSelectStep: (stepId: string) => void;
  readonly dock: {
    readonly id: string;
    readonly label: string;
    readonly icon: IconName;
    readonly disabled: boolean;
    readonly onClick: () => void;
  };
}

/**
 * Panel lateral contraído (~56px, escritorio): expandir, anillo de progreso mini, accesos (Reportar conserva el
 * rojo), un icono por sección con badge de pendientes y la siguiente acción. Todo con tooltip.
 */
export function CollapsedRail({
  program,
  summary,
  ready,
  links,
  completedIds,
  activeStepId,
  onExpand,
  onSelectStep,
  dock,
}: CollapsedRailProps) {
  const { labels } = program;
  const text = formatTemplate(labels.progressTemplate, {
    completed: summary.completed,
    total: summary.total,
    percent: summary.percent,
  });
  return (
    <div className="flex h-full w-14 flex-col items-center gap-3 py-4" data-sidebar-rail>
      <h1 className="sr-only">{program.projectName}</h1>
      <IconButton icon="panel-left-open" label={labels.sidebar.expand} aria-expanded={false} aria-keyshortcuts="[" onClick={onExpand} />
      <ProgressRing
        value={ready ? summary.percent : null}
        complete={ready && summary.isComplete}
        label={labels.progressAriaLabel}
        valueText={ready ? text : labels.loading}
      />
      <nav aria-label={labels.headerLinksLabel}>
        <ul className="flex flex-col gap-2">
          {links.map((link) => (
            <li key={link.id}>
              <IconButton href={link.href} icon={link.icon} label={link.title} tone={link.tone === 'danger' ? 'danger' : 'neutral'} />
            </li>
          ))}
        </ul>
      </nav>
      <span aria-hidden="true" className="h-px w-8 bg-zinc-200" />
      <nav aria-label={labels.stepsNavLabel}>
        <ul className="flex flex-col gap-2">
          {program.steps.map((step) => {
            const p = computeStepProgress(step, completedIds);
            const pending = ready ? p.total - p.completed : p.total;
            const label = formatTemplate(labels.sidebar.sectionTooltipTemplate, {
              title: step.shortTitle,
              completed: ready ? p.completed : '–',
              total: p.total,
              pending,
            });
            return (
              <li key={step.id}>
                <IconButton
                  icon={step.icon}
                  label={label}
                  aria-current={step.id === activeStepId ? 'step' : undefined}
                  badge={ready && pending > 0 ? String(pending) : undefined}
                  className={cn(step.id === activeStepId && 'border-zinc-900 text-zinc-900')}
                  onClick={() => onSelectStep(step.id)}
                />
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="flex-1" />
      <IconButton
        id={dock.id}
        icon={dock.icon}
        label={dock.label}
        tone="primary"
        disabled={dock.disabled}
        onClick={dock.onClick}
      />
    </div>
  );
}
