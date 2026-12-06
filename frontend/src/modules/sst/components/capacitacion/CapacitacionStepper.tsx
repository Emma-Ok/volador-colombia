import { cn } from '@core/lib/cn';
import { Icon } from '@core/ui/icons/Icon';
import { focusRing } from '@core/ui/tokens';
import type { CapacitacionPlayerTexts, CapacitacionStep, CapacitacionStepId, CapacitacionStepState } from '@modules/sst/domain/types';
import { formatTemplate } from '@modules/sst/services/progress';

export interface CapacitacionStepperProps {
  readonly steps: readonly CapacitacionStep[];
  readonly states: Readonly<Record<CapacitacionStepId, CapacitacionStepState>>;
  /** Destino de los pasos `available` (p. ej. la evaluación al completar el video). */
  readonly hrefs: Readonly<Partial<Record<CapacitacionStepId, string>>>;
  readonly texts: Pick<CapacitacionPlayerTexts, 'stepperLabel' | 'stepCounter' | 'stepStates'>;
}

const markerClass: Record<CapacitacionStepState, string> = {
  done: 'border-emerald-600 bg-emerald-600 text-white',
  current: 'border-brand bg-brand text-brand-foreground',
  available: 'border-zinc-900 bg-white text-zinc-900',
  locked: 'border-zinc-200 bg-zinc-50 text-zinc-400',
};

const titleClass: Record<CapacitacionStepState, string> = {
  done: 'text-zinc-900',
  current: 'text-zinc-900 font-semibold',
  available: 'text-zinc-900',
  locked: 'text-zinc-500',
};

/**
 * Stepper de 4 pasos (`<ol>`). Móvil (360px): marcadores en fila con el título debajo, ajustado en dos líneas.
 * Solo los pasos `available` son enlaces; los bloqueados se ven atenuados con candado y no responden.
 */
export function CapacitacionStepper({ steps, states, hrefs, texts }: CapacitacionStepperProps) {
  return (
    <nav aria-label={texts.stepperLabel}>
      <ol className="grid grid-cols-4 gap-1 sm:gap-3">
        {steps.map((step, index) => {
          const state = states[step.id];
          const href = state === 'available' ? hrefs[step.id] : undefined;
          const counter = formatTemplate(texts.stepCounter, { n: index + 1, total: steps.length });
          const content = (
            <>
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-full border font-mono text-xs tabular-nums',
                  markerClass[state],
                )}
              >
                {state === 'done' ? (
                  <Icon name="check" className="size-4" />
                ) : state === 'locked' ? (
                  <Icon name="lock" className="size-3.5" />
                ) : (
                  index + 1
                )}
              </span>
              <span className={cn('text-xs leading-tight text-balance sm:text-sm', titleClass[state])}>{step.title}</span>
              <span className="sr-only">
                {counter}, {texts.stepStates[state]}
              </span>
            </>
          );
          const itemClass =
            'flex min-h-11 flex-col items-center gap-1.5 rounded-lg px-1 py-1 text-center sm:flex-row sm:gap-2 sm:text-left';
          return (
            <li key={step.id} aria-current={state === 'current' ? 'step' : undefined} className="min-w-0">
              {href ? (
                <a href={href} className={cn(itemClass, 'transition-colors hover:bg-zinc-100', focusRing)}>
                  {content}
                </a>
              ) : (
                <div className={itemClass} aria-disabled={state === 'locked' ? true : undefined}>
                  {content}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
