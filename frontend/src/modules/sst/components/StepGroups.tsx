import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { CollapseContent } from '@core/ui/motion/CollapseContent';
import { MOTION, useAutoAnimateList } from '@core/ui/motion/MotionList';
import { TaskRow } from '@core/ui/molecules/TaskRow';
import { Collapsible, CollapsibleTrigger } from '@core/ui/primitives/collapsible';
import { focusRing } from '@core/ui/tokens';
import type { Activity, InductionLabels, InductionStep } from '@modules/sst/domain/types';
import { ActivityRowMeta } from '@modules/sst/components/ActivityLabel';
import {
  activityDomId,
  computeStepProgress,
  countsTowardProgress,
  formatTemplate,
  isAvailable,
} from '@modules/sst/services/progress';

export interface StepGroupsProps {
  readonly steps: readonly InductionStep[];
  readonly activeStepId: string;
  readonly labels: InductionLabels;
  readonly ready: boolean;
  readonly completedIds: readonly string[];
  readonly isCompleted: (id: string) => boolean;
  /** Siguiente pendiente (lleva el pulso). */
  readonly nextId: string | undefined;
  /** Seleccionada en la vista maestro-detalle. */
  readonly selectedId: string | undefined;
  /** `true` si las filas abren un drawer (móvil). */
  readonly opensDialog: boolean;
  /** Tooltips con el título completo (escritorio). */
  readonly tooltips: boolean;
  /** En móvil, oculta la lista mientras se muestra el resumen final. */
  readonly hidden: boolean;
  /** Sección → abierta. */
  readonly expanded: Readonly<Record<string, boolean>>;
  /** `false` mientras se aplica el estado inicial (sin animar el plegado). */
  readonly animate: boolean;
  /** `layoutId` del fondo compartido de la fila seleccionada. */
  readonly indicatorLayoutId: string;
  readonly onToggleSection: (stepId: string, open: boolean) => void;
  readonly onOpen: (activity: Activity) => void;
  readonly onSwipe: (direction: 1 | -1) => void;
  readonly onReset: () => void;
}

const SWIPE_MIN = 60;

/**
 * Pasos de la inducción como secciones plegables (`Collapsible`), en un solo DOM.
 * Móvil: acordeón bajo el selector de pasos (título completo + instrucción). Escritorio (`desk`): grupos de la
 * barra lateral con encabezado pequeño, contador en mono (nunca recortado) y chevron que rota al abrir.
 */
export function StepGroups({
  steps,
  activeStepId,
  labels,
  ready,
  completedIds,
  isCompleted,
  nextId,
  selectedId,
  opensDialog,
  tooltips,
  hidden,
  expanded,
  animate,
  indicatorLayoutId,
  onToggleSection,
  onOpen,
  onSwipe,
  onReset,
}: StepGroupsProps) {
  const start = useRef<{ x: number; y: number } | null>(null);

  // Deslizar horizontalmente (táctil) cambia de paso.
  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    start.current = e.pointerType === 'touch' ? { x: e.clientX, y: e.clientY } : null;
  };
  const onPointerUp = (e: PointerEvent<HTMLElement>) => {
    const s = start.current;
    start.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) > SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * 1.5) onSwipe(dx < 0 ? 1 : -1);
  };

  const handleReset = () => {
    if (window.confirm(labels.resetConfirm)) onReset();
  };

  return (
    <div className={cn('flex flex-col gap-3 pb-4 desk:gap-4 desk:pt-1', hidden && 'hidden desk:flex')}>
      {steps.map((step, index) => (
        <StepGroup
          key={step.id}
          step={step}
          active={step.id === activeStepId}
          first={index === 0}
          open={expanded[step.id] === true}
          animate={animate}
          labels={labels}
          ready={ready}
          completedIds={completedIds}
          isCompleted={isCompleted}
          nextId={nextId}
          selectedId={selectedId}
          opensDialog={opensDialog}
          tooltips={tooltips}
          indicatorLayoutId={indicatorLayoutId}
          onToggle={(open) => onToggleSection(step.id, open)}
          onOpen={onOpen}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => (start.current = null)}
        />
      ))}
      <div className="flex justify-center desk:justify-start">
        <Button variant="ghost" size="sm" icon="refresh" onClick={handleReset} disabled={!ready} className="text-zinc-500 desk:-ml-3">
          {labels.reset}
        </Button>
      </div>
    </div>
  );
}

interface StepGroupProps
  extends Pick<
    StepGroupsProps,
    'labels' | 'ready' | 'completedIds' | 'isCompleted' | 'nextId' | 'selectedId' | 'opensDialog' | 'tooltips' | 'onOpen' | 'animate' | 'indicatorLayoutId'
  > {
  readonly step: InductionStep;
  readonly active: boolean;
  readonly first: boolean;
  readonly open: boolean;
  readonly onToggle: (open: boolean) => void;
  readonly onPointerDown: (e: PointerEvent<HTMLElement>) => void;
  readonly onPointerUp: (e: PointerEvent<HTMLElement>) => void;
  readonly onPointerCancel: () => void;
}

function StepGroup({
  step,
  active,
  first,
  open,
  animate,
  labels,
  ready,
  completedIds,
  isCompleted,
  nextId,
  selectedId,
  opensDialog,
  tooltips,
  indicatorLayoutId,
  onToggle,
  onOpen,
  onPointerDown,
  onPointerUp,
  onPointerCancel,
}: StepGroupProps) {
  const reduced = useReducedMotion();
  const listRef = useAutoAnimateList<HTMLUListElement>();
  const progress = computeStepProgress(step, completedIds);
  const headingId = `paso-${step.id}`;
  const complete = ready && progress.isComplete;
  const counter = formatTemplate(labels.stepProgressTemplate, {
    completed: ready ? progress.completed : '–',
    total: progress.total,
  });

  // Pulso suave en la cabecera cuando la sección pasa a 100% (nunca al cargar).
  const [pulse, setPulse] = useState(0);
  const wasComplete = useRef<boolean | null>(null);
  useEffect(() => {
    if (!ready) return;
    if (wasComplete.current === false && complete) setPulse((n) => n + 1);
    wasComplete.current = complete;
  }, [ready, complete]);

  return (
    <Collapsible open={open} onOpenChange={onToggle} asChild>
      <section
        aria-labelledby={headingId}
        data-step-panel={step.anchor}
        data-align={first ? 'card' : undefined}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        className="scroll-mt-20"
      >
        <h2 id={headingId} className="relative isolate">
          {pulse > 0 && !reduced && (
            <motion.span
              key={pulse}
              aria-hidden="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 1, 0] }}
              transition={{ duration: 2 * MOTION.slow, times: [0, 0.4, 1], ease: 'easeOut' }}
              className="pointer-events-none absolute -inset-x-2 inset-y-0 -z-10 rounded-md bg-emerald-50"
            />
          )}
          <CollapsibleTrigger asChild>
            <button
              type="button"
              aria-current={active ? 'step' : undefined}
              className={cn(
                'flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg py-1 text-left desk:min-h-8',
                // Móvil: título completo del paso. Escritorio: encabezado de grupo pequeño en mayúsculas.
                'text-base font-semibold tracking-tight text-zinc-900',
                'desk:text-xs desk:font-medium desk:tracking-wide desk:uppercase',
                active ? 'desk:text-zinc-900' : 'desk:text-zinc-500 desk:hover:text-zinc-900',
                focusRing,
              )}
            >
              <span className="min-w-0 flex-1 desk:truncate">
                <span className="sr-only hidden desk:inline">{`${labels.stepLabel} ${step.order}: `}</span>
                <span className="desk:hidden">{step.title}</span>
                <span className="hidden desk:inline">{step.shortTitle}</span>
              </span>
              <span
                data-section-counter
                className={cn(
                  'shrink-0 font-mono text-xs font-normal tabular-nums normal-case',
                  complete ? 'text-emerald-700' : 'text-zinc-500',
                  active && !complete && 'desk:text-zinc-900',
                )}
              >
                {counter}
              </span>
              <motion.span
                aria-hidden="true"
                initial={false}
                animate={{ rotate: open ? 180 : 0 }}
                transition={{ duration: reduced ? 0 : MOTION.duration, ease: MOTION.ease }}
                className="flex shrink-0 text-zinc-500"
              >
                <Icon name="chevron-down" />
              </motion.span>
            </button>
          </CollapsibleTrigger>
        </h2>

        <CollapseContent open={open} animate={animate} className="desk:-mx-3">
          <p className="mt-0.5 text-sm text-zinc-600 desk:hidden">{step.description}</p>
          <ul
            ref={listRef}
            className="mt-3 divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-white p-1 desk:mt-1 desk:divide-y-0 desk:border-0 desk:bg-transparent desk:p-0"
          >
            {step.activities.map((activity) => {
              const available = isAvailable(activity);
              const done = ready && isCompleted(activity.id);
              const state = !available ? 'unavailable' : done ? 'done' : activity.id === nextId && ready ? 'next' : 'pending';
              return (
                <li key={activity.id} className="py-0.5 desk:py-0">
                  <TaskRow
                    id={activityDomId(activity.id)}
                    title={activity.title}
                    meta={<ActivityRowMeta activity={activity} labels={labels} />}
                    state={state}
                    stateText={labels.status[!available ? 'unavailable' : done ? 'done' : 'pending']}
                    busy={!ready && countsTowardProgress(activity)}
                    disabled={!available}
                    selected={activity.id === selectedId}
                    opensDialog={opensDialog}
                    tooltip={tooltips}
                    indicatorLayoutId={indicatorLayoutId}
                    onSelect={() => onOpen(activity)}
                  />
                </li>
              );
            })}
          </ul>
        </CollapseContent>
      </section>
    </Collapsible>
  );
}
