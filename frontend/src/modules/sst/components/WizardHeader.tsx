import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '@core/lib/cn';
import { MOTION } from '@core/ui/motion/MotionList';
import { ActionCard } from '@core/ui/molecules/ActionCard';
import { Progress } from '@core/ui/primitives/progress';
import type { InductionLabels, QuickLink } from '@modules/sst/domain/types';
import { formatTemplate, type ProgressSummary } from '@modules/sst/services/progress';

export interface WizardHeaderProps {
  /** Proyecto u obra (línea principal). */
  readonly title: string;
  /** Nombre del programa (línea secundaria). */
  readonly subtitle: string;
  readonly labels: InductionLabels;
  readonly summary: ProgressSummary;
  readonly ready: boolean;
  readonly links: readonly QuickLink[];
  /** Control junto al título. */
  readonly action?: ReactNode;
  /** Oculta los accesos rápidos (p. ej. en la barra compacta). */
  readonly showLinks?: boolean;
  /** Id del título (destino de `aria-labelledby`); único si el encabezado se repite en un drawer. */
  readonly titleId?: string;
}

/**
 * Cabecera fija del panel lateral: proyecto, progreso global (contador en mono con "tick" al subir + barra que
 * anima su ancho) y accesos destacados (la Biblioteca) como tarjetas de acción.
 */
export function WizardHeader({
  title,
  subtitle,
  labels,
  summary,
  ready,
  links,
  action,
  showLinks = true,
  titleId = 'induccion-titulo',
}: WizardHeaderProps) {
  return (
    <header className="pt-4 pb-3 desk:pt-6 desk:pb-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0" data-align="hero">
          <p id={titleId} className="text-base leading-tight font-semibold tracking-tight text-ink">
            {title}
          </p>
          <p className="text-sm text-ink-subtle">{subtitle}</p>
        </div>
        {action}
      </div>

      <ProgresoPrograma labels={labels} summary={summary} ready={ready} />

      {showLinks && (
        <nav aria-label={labels.headerLinksLabel} className="mt-4">
          {/* Con dos o más, dos columnas desde 380px; en celulares de 360px se apilan para no recortar el llamado a la acción. */}
          <ul className={cn('grid grid-cols-1 gap-2', links.length > 1 && 'min-[380px]:grid-cols-2')}>
            {links.map((link) => (
              <li key={link.id} className="min-w-0">
                <ActionCard href={link.href} title={link.title} description={link.description} icon={link.icon} tone={link.tone} />
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}

/** Progreso global: contador en mono con "tick" al subir (no en la carga inicial) + barra que anima su ancho. */
function ProgresoPrograma({ labels, summary, ready }: Pick<WizardHeaderProps, 'labels' | 'summary' | 'ready'>) {
  const reduced = useReducedMotion();
  const text = formatTemplate(labels.progressTemplate, {
    completed: summary.completed,
    total: summary.total,
    percent: summary.percent,
  });
  const counter = ready ? formatTemplate(labels.stepProgressTemplate, { completed: summary.completed, total: summary.total }) : '–';
  // El tick solo acompaña cambios reales (no la carga inicial del progreso).
  const wasReady = useRef(false);
  const tick = wasReady.current && ready && !reduced;
  useEffect(() => {
    wasReady.current = ready;
  }, [ready]);

  return (
    <div className="mt-3" data-program-progress>
      <div className="flex items-baseline justify-between font-mono text-xs tabular-nums">
        <span className="relative inline-flex overflow-hidden text-ink">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={counter}
              initial={tick ? { y: '70%', opacity: 0 } : false}
              animate={{ y: 0, opacity: 1 }}
              exit={tick ? { y: '-70%', opacity: 0 } : { opacity: 0, transition: { duration: 0 } }}
              transition={{ duration: MOTION.fast, ease: MOTION.ease }}
            >
              {counter}
            </motion.span>
          </AnimatePresence>
        </span>
        <span className="text-ink-subtle">{ready ? formatTemplate(labels.percentTemplate, { percent: summary.percent }) : ''}</span>
      </div>
      <Progress
        value={ready ? summary.percent : null}
        aria-label={labels.progressAriaLabel}
        aria-valuenow={ready ? summary.percent : undefined}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext={ready ? text : labels.loading}
        className={cn(
          'mt-1.5 h-1.5 bg-zinc-200 [&>*]:duration-250 [&>*]:ease-out motion-reduce:[&>*]:transition-none',
          summary.isComplete && ready ? '[&>*]:bg-success-graphic' : '[&>*]:bg-ink',
        )}
      />
    </div>
  );
}
