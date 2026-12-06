import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { cn } from '@core/lib/cn';
import { MOTION } from '@core/ui/motion/MotionList';

export type StatusDotState = 'pending' | 'next' | 'done' | 'unavailable';

export interface StatusDotProps {
  readonly state: StatusDotState;
  /** Mientras carga el progreso: mismo tamaño, sin estado. */
  readonly busy?: boolean;
  readonly className?: string;
}

/**
 * Estado de una tarea (decorativo; el texto del estado va aparte para lectores de pantalla).
 * pendiente: anillo zinc · siguiente: anillo zinc-900 con pulso discreto · completado: check emerald ·
 * no disponible: anillo discontinuo. El pulso es la única animación en bucle permitida en el portal.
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
      {shown === 'done' ? (
        <motion.span
          initial={justCompleted ? { scale: 0.6, opacity: 0.4 } : false}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: MOTION.fast, ease: MOTION.ease }}
          className="flex size-4 items-center justify-center rounded-full bg-emerald-600 text-white"
        >
          <svg viewBox="0 0 24 24" className="size-3" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
            <motion.path
              d="M20 6 9 17l-5-5"
              initial={justCompleted ? { pathLength: 0 } : false}
              animate={{ pathLength: 1 }}
              transition={{ duration: MOTION.duration, ease: MOTION.ease, delay: justCompleted ? 0.05 : 0 }}
            />
          </svg>
        </motion.span>
      ) : (
        <span
          className={cn(
            'size-4 rounded-full border-[1.5px]',
            shown === 'pending' && 'border-zinc-300 bg-white',
            shown === 'next' && 'border-zinc-900 bg-white',
            shown === 'unavailable' && 'border-dashed border-zinc-300',
          )}
        />
      )}
      {shown === 'next' && (
        <>
          <span className="absolute size-1.5 rounded-full bg-zinc-900" />
          {!reduced && (
            <motion.span
              className="absolute size-4 rounded-full border border-zinc-900"
              initial={{ scale: 1, opacity: 0.5 }}
              animate={{ scale: 1.9, opacity: 0 }}
              transition={{ duration: 1.6, ease: 'easeOut', repeat: Infinity, repeatDelay: 0.8 }}
            />
          )}
        </>
      )}
    </span>
  );
}
