import { AnimatePresence, LayoutGroup, MotionConfig, motion, useReducedMotion, type Variants } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { cn } from '@core/lib/cn';
import { hasModifier, hasOpenModal, isTypingTarget } from '@core/lib/keyboard';
import { Button } from '@core/ui/atoms/Button';
import { IconBadge } from '@core/ui/atoms/IconBadge';
import { IconButton } from '@core/ui/atoms/IconButton';
import { celebrate } from '@core/ui/celebrate';
import { useMediaQuery, DESKTOP_QUERY } from '@core/ui/hooks/useMediaQuery';
import { Container } from '@core/ui/layout/Container';
import { MOTION } from '@core/ui/motion/MotionList';
import { ActionDock } from '@core/ui/molecules/ActionDock';
import { DetailSheet } from '@core/ui/molecules/DetailSheet';
import { SegmentedRail, type RailItem } from '@core/ui/molecules/SegmentedRail';
import { Toaster } from '@core/ui/molecules/Toaster';
import { TooltipProvider } from '@core/ui/primitives/tooltip';
import { cardSurface } from '@core/ui/tokens';
import type { Activity, InductionProgram, InductionStep, QuickLink } from '@modules/sst/domain/types';
import { ActivityFacts } from '@modules/sst/components/ActivityFacts';
import { ActivityBadges } from '@modules/sst/components/ActivityLabel';
import { ActivityNav } from '@modules/sst/components/ActivityNav';
import { CollapsedRail } from '@modules/sst/components/CollapsedRail';
import { DocumentPreviewPanel, PreviewToggle } from '@modules/sst/components/DocumentPreview';
import { StepGroups } from '@modules/sst/components/StepGroups';
import { SummaryView } from '@modules/sst/components/SummaryView';
import { TaskActions, TaskDetailBody, useFormReturn } from '@modules/sst/components/TaskDetail';
import { WizardHeader } from '@modules/sst/components/WizardHeader';
import { getActivityOrder, getAdjacent } from '@modules/sst/lib/activity-order';
import { resolveExpandedSections, rowBudgetFor } from '@modules/sst/lib/section-state';
import {
  DOCK_CTA_DOM_ID,
  activityDomId,
  computeDockAction,
  computeStepProgress,
  findActivity,
  findFirstStepWithPending,
  findNextPendingInStep,
  findStepByAnchor,
  formatTemplate,
  isAvailable,
  type DockAction,
} from '@modules/sst/services/progress';
import { useInductionProgress } from '@modules/sst/services/useInductionProgress';
import { useInductionView } from '@modules/sst/services/useInductionView';

export interface InductionWizardProps {
  readonly program: InductionProgram;
  readonly quickLinks: readonly QuickLink[];
}

type View = 'step' | 'summary';
type Direction = -1 | 0 | 1;

/** Pausa para ver el check antes de cerrar la hoja y pasar a la siguiente tarea. */
const AUTO_ADVANCE_MS = 600;

/** Ancho del panel lateral expandido (24rem: dos tarjetas de acción sin recortar texto) y del rail contraído. */
const SIDEBAR_WIDTH = 384;
const RAIL_WIDTH = 56;

/** Parámetro de URL de la actividad abierta (`?a=<id>`). */
const ACTIVITY_PARAM = 'a';
const SIDEBAR_DOM_ID = 'induccion-panel-lateral';
const ROW_INDICATOR_ID = 'induccion-fila-activa';

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function firstStep(program: InductionProgram): InductionStep {
  const step = program.steps[0];
  if (!step) throw new Error('El programa de inducción no tiene pasos');
  return step;
}

/** Un toast por acción: si completar una actividad cierra el paso, el aviso del paso sustituye al de la actividad. */
const PROGRESS_TOAST_ID = 'induction-progress';

/** Separación de los toasts en móvil: por encima de la barra de acción fija. */
const DOCK_TOAST_OFFSET = 88;

function stepOf(program: InductionProgram, activityId: string): InductionStep | undefined {
  return program.steps.find((s) => s.activities.some((a) => a.id === activityId));
}

/** Cambio de actividad: fade + 8px en la dirección de la navegación (siguiente entra por la derecha). */
const panelVariants: Variants = {
  enter: (dir: Direction) => ({ opacity: 0, x: dir * MOTION.travel, y: dir === 0 ? MOTION.offset : 0 }),
  center: { opacity: 1, x: 0, y: 0 },
  exit: (dir: Direction) => ({ opacity: 0, x: -dir * MOTION.travel, y: 0 }),
};

/**
 * Isla raíz de la inducción (maestro-detalle): único dueño del estado de la página.
 * Móvil: encabezado, selector de pasos fijo, secciones plegables, drawer de detalle y barra de acción.
 * Escritorio (≥1024px): panel lateral contraíble (cabecera fija + una sola zona de scroll + pie fijo) y panel de
 * detalle con navegación Anterior/Siguiente, en un viewport.
 */
export function InductionWizard({ program, quickLinks }: InductionWizardProps) {
  const { status, completedIds, isCompleted, toggle, reset, summary } = useInductionProgress(program);
  const viewPrefs = useInductionView(program);
  const ready = status === 'ready';
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const reducedMotion = useReducedMotion() === true;
  const { labels } = program;
  const order = useMemo(() => getActivityOrder(program), [program]);

  const [activeStepId, setActiveStepId] = useState(() => firstStep(program).id);
  const [view, setView] = useState<View>('step');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);
  const [direction, setDirection] = useState<Direction>(0);
  const [announcement, setAnnouncement] = useState('');
  const focusAfterClose = useRef<HTMLElement | null>(null);
  const advanceTimer = useRef<number | undefined>(undefined);
  const prevStepDone = useRef<ReadonlyMap<string, boolean> | null>(null);
  const prevAllDone = useRef<boolean | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const prevNavRef = useRef<HTMLButtonElement>(null);
  const nextNavRef = useRef<HTMLButtonElement>(null);

  // Secciones plegables: antes de cargar, solo la primera abierta (igual en SSR y en la hidratación).
  const [expanded, setExpanded] = useState<Readonly<Record<string, boolean>>>(() => ({ [firstStep(program).id]: true }));
  const [sectionsReady, setSectionsReady] = useState(false);
  // Las animaciones de plegado/ancho empiezan después de aplicar el estado guardado (al cargar no se anima nada).
  const [settled, setSettled] = useState(false);
  const skipFirstPersist = useRef(true);

  const activeStep = program.steps.find((s) => s.id === activeStepId) ?? firstStep(program);
  const showSummary = view === 'summary' && ready && summary.isComplete;
  const collapsed = isDesktop && viewPrefs.preferences.sidebarCollapsed;

  // --- Paso activo ↔ hash de la URL; actividad ↔ `?a=` -------------------------------------------
  const applyHash = useCallback(
    (ids: readonly string[], complete: boolean) => {
      const hash = window.location.hash.slice(1);
      if (hash === program.completion.anchor && complete) {
        setView('summary');
        return;
      }
      const fromHash = findStepByAnchor(program, hash);
      if (fromHash) {
        setActiveStepId(fromHash.id);
        setView('step');
        return;
      }
      // Sin hash válido: primer paso con pendientes; si no queda ninguno, el resumen.
      const pending = findFirstStepWithPending(program, ids);
      if (pending) {
        setActiveStepId(pending.id);
        setView('step');
      } else if (complete) {
        setView('summary');
      }
    },
    [program],
  );

  useEffect(() => {
    if (!ready || initialized) return;
    // Enlace directo a una actividad (`?a=<id>`): manda sobre el hash.
    const fromParam = new URL(window.location.href).searchParams.get(ACTIVITY_PARAM);
    const linked = fromParam ? findActivity(program, fromParam) : undefined;
    const linkedStep = linked && isAvailable(linked) ? stepOf(program, linked.id) : undefined;
    if (linked && linkedStep) {
      setActiveStepId(linkedStep.id);
      setView('step');
      setSelectedId(linked.id);
    } else {
      applyHash(completedIds, summary.isComplete);
    }
    setInitialized(true);
  }, [ready, initialized, applyHash, completedIds, summary.isComplete, program]);

  useEffect(() => {
    if (!initialized) return;
    const onHash = () => applyHash(completedIds, summary.isComplete);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [initialized, applyHash, completedIds, summary.isComplete]);

  useEffect(() => {
    if (!initialized) return;
    const anchor = showSummary ? program.completion.anchor : activeStep.anchor;
    if (window.location.hash !== `#${anchor}`) window.history.replaceState(null, '', `#${anchor}`);
  }, [initialized, showSummary, activeStep.anchor, program.completion.anchor]);

  useEffect(() => {
    if (!initialized) return;
    const url = new URL(window.location.href);
    const want = showSummary ? null : selectedId;
    if (url.searchParams.get(ACTIVITY_PARAM) === want) return;
    if (want) url.searchParams.set(ACTIVITY_PARAM, want);
    else url.searchParams.delete(ACTIVITY_PARAM);
    window.history.replaceState(null, '', url);
  }, [initialized, selectedId, showSummary]);

  // --- Secciones: estado inicial (guardado + defectos) y persistencia ----------------------------
  useEffect(() => {
    if (!initialized || !viewPrefs.ready || sectionsReady) return;
    const list = listRef.current;
    const rowBudget = isDesktop && list ? rowBudgetFor(list.clientHeight, program.steps.length) : 0;
    setExpanded(
      resolveExpandedSections({
        steps: program.steps,
        completedIds,
        activeStepId,
        stored: viewPrefs.preferences.expandedGroups,
        rowBudget,
      }),
    );
    setSectionsReady(true);
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setSettled(true)));
    return () => cancelAnimationFrame(raf);
  }, [initialized, viewPrefs.ready, viewPrefs.preferences.expandedGroups, sectionsReady, isDesktop, program.steps, completedIds, activeStepId]);

  const { setExpandedGroups } = viewPrefs;
  useEffect(() => {
    if (!sectionsReady) return;
    // El estado calculado al cargar no se guarda: solo lo que cambia después (el trabajador o la navegación).
    if (skipFirstPersist.current) {
      skipFirstPersist.current = false;
      return;
    }
    setExpandedGroups(expanded);
  }, [expanded, sectionsReady, setExpandedGroups]);

  const openSection = useCallback((stepId: string) => {
    setExpanded((prev) => (prev[stepId] === true ? prev : { ...prev, [stepId]: true }));
  }, []);

  // --- Paso completado (toast + pliegue + pulso) y 100% (confeti): solo en transiciones ----------
  useEffect(() => {
    if (!ready) return;
    const now = new Map(program.steps.map((s) => [s.id, computeStepProgress(s, completedIds).isComplete]));
    const prev = prevStepDone.current;
    if (prev) {
      const justDone = program.steps.filter((s) => now.get(s.id) === true && prev.get(s.id) === false);
      const first = justDone[0];
      if (first) toast.success(formatTemplate(labels.toast.stepDone, { order: first.order }), { id: PROGRESS_TOAST_ID });
      // Las secciones completas al 100% se pliegan solas.
      if (justDone.length > 0) {
        setExpanded((current) => ({ ...current, ...Object.fromEntries(justDone.map((s) => [s.id, false])) }));
      }
    }
    prevStepDone.current = now;

    if (prevAllDone.current === false && summary.isComplete) void celebrate();
    prevAllDone.current = summary.isComplete;
  }, [ready, completedIds, program.steps, summary.isComplete, labels.toast.stepDone]);

  useEffect(() => () => window.clearTimeout(advanceTimer.current), []);

  // --- Derivados ---------------------------------------------------------------------------------
  const nextInStep = findNextPendingInStep(activeStep, completedIds);
  const detailActivity = useMemo(() => {
    const selected = selectedId ? findActivity(program, selectedId) : undefined;
    if (selected) return selected;
    return isDesktop && ready ? nextInStep : undefined;
  }, [selectedId, program, isDesktop, ready, nextInStep]);
  const form = useFormReturn(detailActivity?.id);
  const adjacent = detailActivity ? getAdjacent(order, detailActivity.id) : undefined;
  const canFinish = ready && summary.isComplete;

  // Vista previa del formato: se abre por actividad y se cierra al cambiar de actividad o cerrar la hoja.
  const [previewFor, setPreviewFor] = useState<string | null>(null);
  useEffect(() => setPreviewFor(null), [detailActivity?.id]);
  const previewOpen = detailActivity !== undefined && previewFor === detailActivity.id;
  const togglePreview = (id: string) => setPreviewFor((current) => (current === id ? null : id));

  const indexOf = useCallback((id: string | undefined) => (id ? order.findIndex((a) => a.id === id) : -1), [order]);

  /** Selecciona una actividad calculando la dirección del cambio (para la animación del detalle). */
  const select = useCallback(
    (activity: Activity | undefined, forced?: Direction) => {
      if (!activity) {
        setDirection(0);
        setSelectedId(null);
        return;
      }
      const from = indexOf(detailActivity?.id);
      const to = indexOf(activity.id);
      setDirection(forced ?? (from === -1 || to === -1 ? 0 : (Math.sign(to - from) as Direction)));
      setSelectedId(activity.id);
    },
    [indexOf, detailActivity?.id],
  );

  /** Lleva la fila de una actividad a la vista dentro de la zona de scroll (tras abrir su sección). */
  const revealRow = useCallback(
    (activityId: string, waitForExpand: boolean) => {
      const run = () => document.getElementById(activityDomId(activityId))?.scrollIntoView({ block: 'nearest' });
      if (waitForExpand && !reducedMotion) window.setTimeout(run, MOTION.duration * 1000 + 30);
      else requestAnimationFrame(run);
    },
    [reducedMotion],
  );

  const goToStep = useCallback(
    (stepId: string) => {
      setActiveStepId(stepId);
      setView('step');
      select(undefined);
      openSection(stepId);
      if (isDesktop) return;
      const step = program.steps.find((s) => s.id === stepId);
      const panel = step ? document.querySelector(`[data-step-panel="${step.anchor}"]`) : null;
      if (panel && window.scrollY > 0) {
        panel.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      }
    },
    [isDesktop, openSection, program.steps, select],
  );

  const swipe = (dir: 1 | -1) => {
    const index = program.steps.indexOf(activeStep) + dir;
    const step = program.steps[index];
    if (step) goToStep(step.id);
  };

  const openActivity = (activity: Activity, forced?: Direction) => {
    if (!isAvailable(activity)) return;
    focusAfterClose.current = null;
    const step = stepOf(program, activity.id);
    if (step && step.id !== activeStepId) setActiveStepId(step.id);
    if (step) openSection(step.id);
    setView('step');
    select(activity, forced);
  };

  // --- Anterior / Siguiente (botones, ←/→ y j/k) -------------------------------------------------
  const navigate = (dir: 1 | -1) => {
    if (!adjacent) return;
    const target = dir === 1 ? adjacent.next : adjacent.prev;
    if (!target) return;
    const step = stepOf(program, target.id);
    const wasOpen = step ? expanded[step.id] === true : true;
    openActivity(target, dir);
    const to = adjacent.index + dir;
    setAnnouncement(formatTemplate(labels.navigation.announceTemplate, { index: to + 1, total: order.length, title: target.title }));
    revealRow(target.id, !wasOpen);
    // Si el botón pulsado queda deshabilitado (extremo), el foco pasa al otro en vez de perderse.
    const reachedStart = dir === -1 && to === 0;
    const reachedEnd = dir === 1 && to === order.length - 1;
    if (reachedStart || reachedEnd) {
      requestAnimationFrame(() => {
        const pressed = reachedStart ? prevNavRef.current : nextNavRef.current;
        if (pressed && document.activeElement === pressed && pressed.disabled) {
          (reachedStart ? nextNavRef.current : prevNavRef.current)?.focus();
        } else if (document.activeElement === document.body) {
          (reachedStart ? nextNavRef.current : prevNavRef.current)?.focus();
        }
      });
    }
  };

  const finish = () => {
    select(undefined);
    setView('summary');
  };

  const toggleSidebar = useCallback(() => {
    viewPrefs.setSidebarCollapsed(!viewPrefs.preferences.sidebarCollapsed);
  }, [viewPrefs]);

  // Atajos de escritorio: ←/→ o j/k cambian de actividad; `[` contrae/expande el panel lateral.
  const shortcuts = useRef({ navigate, toggleSidebar, enabled: false });
  useEffect(() => {
    shortcuts.current = { navigate, toggleSidebar, enabled: isDesktop && ready && !showSummary };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const s = shortcuts.current;
      if (!s.enabled || event.defaultPrevented || hasModifier(event)) return;
      if (isTypingTarget(event.target) || hasOpenModal(document)) return;
      switch (event.key) {
        case 'ArrowRight':
        case 'j':
        case 'J':
          event.preventDefault();
          s.navigate(1);
          return;
        case 'ArrowLeft':
        case 'k':
        case 'K':
          event.preventDefault();
          s.navigate(-1);
          return;
        case '[':
          event.preventDefault();
          s.toggleSidebar();
          return;
        default:
          return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // --- Completar desde el drawer / el panel ------------------------------------------------------
  const handleToggle = (id: string) => {
    const completing = !isCompleted(id);
    toggle(id);
    window.clearTimeout(advanceTimer.current);
    if (!completing) return;
    toast.success(formatTemplate(labels.toast.activityDone, { completed: summary.completed + 1, total: summary.total }), {
      id: PROGRESS_TOAST_ID,
    });
    const step = stepOf(program, id) ?? activeStep;
    const after = [...completedIds, id];
    advanceTimer.current = window.setTimeout(() => {
      const next = findNextPendingInStep(step, after);
      const target = () => document.getElementById(next ? activityDomId(next.id) : DOCK_CTA_DOM_ID);
      if (isDesktop) {
        if (next) select(next, 1);
        else select(undefined);
        target()?.focus();
      } else {
        focusAfterClose.current = target();
        select(undefined);
      }
    }, AUTO_ADVANCE_MS);
  };

  const handleReset = () => {
    reset();
    select(undefined);
    toast(labels.toast.reset);
  };

  const closeSheet = useCallback(() => {
    window.clearTimeout(advanceTimer.current);
    setDirection(0);
    setSelectedId(null);
  }, []);

  const railItems: RailItem[] = program.steps.map((step) => {
    const p = computeStepProgress(step, completedIds);
    return {
      id: step.id,
      order: step.order,
      label: step.shortTitle,
      done: ready && p.isComplete,
      meta: formatTemplate(labels.stepProgressTemplate, { completed: ready ? p.completed : '–', total: p.total }),
    };
  });

  const dock: DockAction = computeDockAction(program, completedIds, activeStep, showSummary ? 'summary' : 'step');
  const dockLabel = (() => {
    switch (dock.kind) {
      case 'continue':
        return formatTemplate(labels.dock.continue, { title: dock.activity.title });
      case 'step':
        return formatTemplate(labels.dock.nextStep, { order: dock.step.order, title: dock.step.shortTitle });
      case 'summary':
        return labels.dock.summary;
      case 'back':
        return labels.dock.backToSteps;
    }
  })();
  const runDock = () => {
    switch (dock.kind) {
      case 'continue':
        openActivity(dock.activity);
        return;
      case 'step':
        goToStep(dock.step.id);
        return;
      case 'summary':
        select(undefined);
        setView('summary');
        return;
      case 'back':
        setView('step');
        return;
    }
  };

  const sheetActivity = !isDesktop ? detailActivity : undefined;
  const previewToggleFor = (activity: Activity) =>
    activity.kind === 'document' ? (
      <PreviewToggle activity={activity} labels={labels} open={previewOpen} onToggle={() => togglePreview(activity.id)} />
    ) : undefined;
  const previewPanelFor = (activity: Activity) =>
    activity.kind === 'document' ? <DocumentPreviewPanel activity={activity} labels={labels} viewer={program.documentViewer} open={previewOpen} /> : null;
  const factsFor = (activity: Activity) => (
    <ActivityFacts
      activity={activity}
      defaults={program.metaDefaults}
      labels={labels.meta}
      className="mt-6 border-t border-zinc-100 pt-5"
    />
  );
  // Escritorio: "Vista previa" va junto a la acción principal. Móvil: el pie del drawer conserva solo
  // las dos acciones (descargar y confirmar) y el botón de vista previa va en el cuerpo, sobre el visor.
  const actionsFor = (activity: Activity, layout: 'inline' | 'stacked') => (
    <TaskActions
      activity={activity}
      labels={labels}
      completed={isCompleted(activity.id)}
      ready={ready}
      onToggle={handleToggle}
      onOpenForm={form.arm}
      layout={layout}
      secondary={layout === 'inline' ? previewToggleFor(activity) : undefined}
    />
  );
  const navFor = (compact: boolean) =>
    adjacent && adjacent.index !== -1 ? (
      <ActivityNav
        labels={labels.navigation}
        index={adjacent.index}
        total={adjacent.total}
        prev={adjacent.prev}
        next={adjacent.next}
        canFinish={canFinish}
        onPrev={() => navigate(-1)}
        onNext={() => navigate(1)}
        onFinish={finish}
        compact={compact}
        prevRef={prevNavRef}
        nextRef={nextNavRef}
      />
    ) : null;

  const progressText = formatTemplate(labels.progressTemplate, {
    completed: summary.completed,
    total: summary.total,
    percent: summary.percent,
  });
  const animateLayout = settled && !reducedMotion;

  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider delayDuration={400}>
        <div
          aria-busy={!ready}
          data-status={status}
          data-sections={sectionsReady ? 'ready' : 'loading'}
          className="desk:h-full"
        >
          <Container className="flex flex-col pb-4 desk:h-full desk:flex-row desk:pb-0">
            {/* Panel lateral. Escritorio: 352px ↔ rail de 56px (ancho animado); el blanco llega al borde izquierdo. */}
            <motion.aside
              id={SIDEBAR_DOM_ID}
              data-collapsed={collapsed ? 'true' : 'false'}
              initial={false}
              animate={{ width: isDesktop ? (collapsed ? RAIL_WIDTH : SIDEBAR_WIDTH) : 'auto' }}
              transition={{ duration: animateLayout ? MOTION.slow : 0, ease: MOTION.ease }}
              className="relative min-w-0 desk:h-full desk:w-[24rem] desk:shrink-0 desk:border-r desk:border-zinc-200 desk:bg-white desk:before:absolute desk:before:inset-y-0 desk:before:right-full desk:before:w-[50vw] desk:before:bg-white"
            >
              <div className="desk:h-full desk:overflow-hidden">
                {collapsed ? (
                  <CollapsedRail
                    program={program}
                    summary={summary}
                    ready={ready}
                    links={quickLinks}
                    completedIds={completedIds}
                    activeStepId={activeStep.id}
                    onExpand={toggleSidebar}
                    onSelectStep={goToStep}
                    dock={{
                      id: DOCK_CTA_DOM_ID,
                      label: ready ? dockLabel : labels.loading,
                      icon: dock.kind === 'back' ? 'arrow-left' : 'arrow-right',
                      disabled: !ready,
                      onClick: runDock,
                    }}
                  />
                ) : (
                  <div className="flex flex-col desk:h-full desk:w-[24rem]">
                    <div className="desk:pr-4">
                      <WizardHeader
                        program={program}
                        summary={summary}
                        ready={ready}
                        links={quickLinks}
                        action={
                          isDesktop ? (
                            <IconButton
                              icon="panel-left-close"
                              label={labels.sidebar.collapse}
                              aria-expanded
                              aria-controls={SIDEBAR_DOM_ID}
                              aria-keyshortcuts="["
                              tooltipSide="bottom"
                              className="-mt-1 size-9 border-transparent bg-transparent shadow-none hover:border-zinc-200"
                              onClick={toggleSidebar}
                            />
                          ) : undefined
                        }
                      />
                    </div>
                    <SegmentedRail
                      items={railItems}
                      activeId={activeStep.id}
                      onSelect={goToStep}
                      ariaLabel={labels.stepsNavLabel}
                      orderLabel={labels.stepLabel}
                      className="mb-3"
                    />
                    {/* Única zona de scroll del panel (escritorio): barra fina y estable. */}
                    <motion.div
                      ref={listRef}
                      layoutScroll
                      data-sidebar-scroll
                      className="desk:-ml-3 desk:min-h-0 desk:flex-1 desk:pl-3 desk:pr-3 desk:scroll-zone"
                    >
                      <LayoutGroup id="induccion-lista">
                        <StepGroups
                          steps={program.steps}
                          activeStepId={activeStep.id}
                          labels={labels}
                          ready={ready}
                          completedIds={completedIds}
                          isCompleted={isCompleted}
                          nextId={nextInStep?.id}
                          selectedId={isDesktop ? detailActivity?.id : undefined}
                          opensDialog={!isDesktop}
                          tooltips={isDesktop}
                          hidden={showSummary}
                          expanded={expanded}
                          animate={settled}
                          indicatorLayoutId={ROW_INDICATOR_ID}
                          onToggleSection={(stepId, open) => setExpanded((prev) => ({ ...prev, [stepId]: open }))}
                          onOpen={(activity) => openActivity(activity)}
                          onSwipe={swipe}
                          onReset={handleReset}
                        />
                      </LayoutGroup>
                    </motion.div>
                    <ActionDock className="desk:border-t desk:border-zinc-200 desk:py-4 desk:pr-4">
                      <span className="font-mono text-xs text-zinc-500 tabular-nums desk:hidden">
                        {ready ? formatTemplate(labels.stepProgressTemplate, { completed: summary.completed, total: summary.total }) : '–'}
                      </span>
                      <Button
                        id={DOCK_CTA_DOM_ID}
                        size="md"
                        icon={dock.kind === 'back' ? 'arrow-left' : 'arrow-right'}
                        iconPosition={dock.kind === 'back' ? 'start' : 'end'}
                        disabled={!ready}
                        onClick={runDock}
                        className="min-w-0 flex-1 justify-between desk:max-w-full desk:flex-none desk:justify-start"
                      >
                        {ready ? dockLabel : labels.loading}
                      </Button>
                    </ActionDock>
                  </div>
                )}
              </div>
            </motion.aside>

            {/* Área de detalle: en móvil solo el resumen; en escritorio, detalle de la tarea o resumen. */}
            <div
              className={cn(
                showSummary ? 'block' : 'hidden',
                'relative min-w-0 desk:flex desk:flex-1 desk:flex-col desk:overflow-y-auto desk:pl-10',
              )}
            >
              <div className="mx-auto w-full max-w-3xl desk:py-8">
                <AnimatePresence mode="wait" initial={false} custom={direction}>
                  <motion.div
                    key={showSummary ? 'summary' : (isDesktop && detailActivity?.id) || 'empty'}
                    custom={direction}
                    variants={panelVariants}
                    initial={reducedMotion ? false : 'enter'}
                    animate="center"
                    exit={reducedMotion ? { opacity: 0, transition: { duration: 0 } } : 'exit'}
                    transition={{ duration: reducedMotion ? 0 : MOTION.duration, ease: MOTION.ease }}
                  >
                    {showSummary ? (
                      <SummaryView completion={program.completion} />
                    ) : isDesktop && detailActivity ? (
                      <section aria-label={labels.detailRegionLabel} className={cn(cardSurface, 'p-8')}>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <ActivityBadges activity={detailActivity} labels={labels} />
                        </div>
                        <h2 className="mt-3 text-2xl font-semibold tracking-tight text-zinc-900">{detailActivity.title}</h2>
                        <div className="mt-4">
                          <TaskDetailBody activity={detailActivity} labels={labels} formReturned={form.returned} />
                        </div>
                        <div className="mt-6 border-t border-zinc-100 pt-6">{actionsFor(detailActivity, 'inline')}</div>
                        {previewPanelFor(detailActivity)}
                        {factsFor(detailActivity)}
                      </section>
                    ) : (
                      <div className="hidden flex-col items-center gap-3 py-24 text-center desk:flex">
                        <IconBadge icon="clipboard" />
                        <p className="max-w-xs text-sm text-zinc-500">{ready ? labels.selectTaskHint : labels.loading}</p>
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>
                {/*
                  Pie del panel de detalle, bajo la tarjeta: fuera de la animación (los botones conservan el foco al
                  navegar) y sin fijarlo abajo (nunca tapa las acciones principales de la tarea).
                */}
                {isDesktop && !showSummary && detailActivity && <div className="mt-4">{navFor(false)}</div>}
              </div>
            </div>
          </Container>

          <DetailSheet
            open={sheetActivity !== undefined}
            onClose={closeSheet}
            title={sheetActivity?.title ?? ''}
            eyebrow={sheetActivity ? <ActivityBadges activity={sheetActivity} labels={labels} /> : undefined}
            closeLabel={labels.close}
            finalFocus={() => focusAfterClose.current}
            footer={
              sheetActivity ? (
                <>
                  {navFor(true)}
                  {actionsFor(sheetActivity, 'stacked')}
                </>
              ) : undefined
            }
          >
            {sheetActivity && (
              <>
                <TaskDetailBody activity={sheetActivity} labels={labels} formReturned={form.returned} />
                {sheetActivity.kind === 'document' && <div className="mt-4">{previewToggleFor(sheetActivity)}</div>}
                {previewPanelFor(sheetActivity)}
                {factsFor(sheetActivity)}
              </>
            )}
          </DetailSheet>
          <p aria-live="polite" className="sr-only">
            {ready ? progressText : labels.loading}
          </p>
          <p aria-live="polite" className="sr-only" data-nav-announcer>
            {announcement}
          </p>
          <Toaster mobileBottomOffset={DOCK_TOAST_OFFSET} />
        </div>
      </TooltipProvider>
    </MotionConfig>
  );
}
