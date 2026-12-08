import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { cn } from '@core/lib/cn';
import { Icon } from '@core/ui/icons/Icon';
import { MOTION } from '@core/ui/motion/MotionList';

export type StatusDotState = 'pending' | 'next' | 'progress' | 'done' | 'unavailable' | 'locked';

export interface StatusDotProps {
  readonly state: StatusDotState;
  /** Mientras carga el progreso: mismo tamaño, sin estado. */
  readonly busy?: boolean;
  readonly className?: string;
}

/**
 * Estado de una tarea (decorativo; el texto del estado va aparte para lectores de pantalla).
 * pendiente: anillo zinc · siguiente: anillo zinc-900 con pulso discreto · en progreso: medio círculo ·
 * completado: check emerald · no disponible: anillo discontinuo · bloqueada: candado. El pulso es la única animación en bucle permitida en el portal.
 * Al pasar a completado (no al cargar ni al montarse ya completado) el círculo entra con escala y el check se
 * dibuja (`pathLength`, 200ms).
 */
export function StatusDot({ state, busy = false, className }: StatusDotProps) {
  const reduced = useReducedMotion();
  const shown: StatusDotState = busy ? 'pending' : state;
  // Último estado real visto (no durante la carga): solo una transición real a `done` dibuja el check.
  const lastReal = useRef<StatusDotState | null>(busy ? null : state);
  const justCompleted = !reduced && shown === 'done' && lastReal.current !== null && lastReal.current !== 'done';
  useEffect(() => {
    if (!busy) lastReal.current = state;
  }, [busy, state]);
  return (
    <span aria-hidden="true" className={cn('relative flex size-4 shrink-0 items-center justify-center', className)}>
      {shown === 'done' && <Completado animar={justCompleted} />}
      {shown === 'locked' && <Icon name="lock" className="size-3.5 text-locked" />}
      {shown !== 'done' && shown !== 'locked' && <Anillo shown={shown} />}
      {shown === 'next' && <Pulso />}
    </span>
  );
}

/** Check emerald; al completarse de verdad entra con escala y el trazo se dibuja. */
function Completado({ animar }: { readonly animar: boolean }) {
  return (
    <motion.span
      initial={animar ? { scale: 0.6, opacity: 0.4 } : false}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ duration: MOTION.fast, ease: MOTION.ease }}
      className="flex size-4 items-center justify-center rounded-full bg-success-graphic text-white"
    >
      <svg
        viewBox="0 0 24 24"
        className="size-3"
        fill="none"
        stroke="currentColor"
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <motion.path
          d="M20 6 9 17l-5-5"
          initial={animar ? { pathLength: 0 } : false}
          animate={{ pathLength: 1 }}
          transition={{ duration: MOTION.duration, ease: MOTION.ease, delay: animar ? 0.05 : 0 }}
        />
      </svg>
    </motion.span>
  );
}

/** Anillo de pendiente, siguiente, en progreso (medio círculo) o no disponible (discontinuo). */
function Anillo({ shown }: { readonly shown: StatusDotState }) {
  return (
    <span
      className={cn(
        'size-4 rounded-full border-[1.5px]',
        shown === 'progress' && 'border-ink bg-[linear-gradient(90deg,var(--color-zinc-900)_50%,white_50%)]',
        // Contorno `line-control` (3.6:1): el pendiente se distingue del fondo a pleno sol.
        shown === 'pending' && 'border-line-control bg-surface',
        shown === 'next' && 'border-ink bg-surface',
        shown === 'unavailable' && 'border-dashed border-line-control',
      )}
    />
  );
}

/** "Siguiente": punto central y pulso discreto (la única animación en bucle del portal). */
function Pulso() {
  return (
    <>
      <span className="absolute size-1.5 rounded-full bg-ink" />
      {/* Siempre en el DOM (SSR = hidratación); con reduced-motion lo oculta el CSS, no un `if` en JS. */}
      <motion.span
        className="absolute size-4 rounded-full border border-ink motion-reduce:hidden"
        initial={{ scale: 1, opacity: 0.5 }}
        animate={{ scale: 1.9, opacity: 0 }}
        transition={{ duration: 1.6, ease: 'easeOut', repeat: Infinity, repeatDelay: 0.8 }}
      />
    </>
  );
}
