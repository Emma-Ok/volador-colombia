import { useAutoAnimate } from '@formkit/auto-animate/react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Children, isValidElement, useEffect, type ReactElement, type ReactNode } from 'react';

/**
 * Presupuesto de movimiento del sistema de diseño: 150–250ms con curva ease-out, solo `transform`/`opacity`
 * (más las alturas y el ancho indicados), nada con `prefers-reduced-motion`.
 * - `offset`: entradas de listas (≤ 6px). `travel`: cambio de panel en la dirección de la navegación (8px).
 * - `fast` (150ms): respuestas a hover/press y ticks. `duration` (200ms): entradas, paneles, plegados.
 */
export const MOTION = {
  fast: 0.15,
  duration: 0.2,
  slow: 0.25,
  offset: 6,
  travel: 8,
  stagger: 0.04,
  maxStaggered: 8,
  /** ease-out (salida rápida, frenado suave). */
  ease: [0.22, 1, 0.36, 1],
} as const;

export interface MotionListProps {
  readonly children: ReactNode;
  readonly className?: string;
  readonly as?: 'ul' | 'ol' | 'div';
  /**
   * `false` (por defecto): lo que llega renderizado desde el servidor no se anima (el contenido nunca depende
   * de JS para verse); solo entran con escalonado los elementos que aparecen después (p. ej. al filtrar).
   */
  readonly animateOnMount?: boolean;
}

/** Lista con entrada escalonada. Cada hijo debe tener `key` estable. */
export function MotionList({ children, className, as = 'ul', animateOnMount = false }: MotionListProps) {
  const reduced = useReducedMotion();
  const Tag = motion[as];
  const Item = as === 'div' ? motion.div : motion.li;
  const items = Children.toArray(children).filter(isValidElement) as ReactElement[];
  return (
    <Tag className={className}>
      <AnimatePresence initial={animateOnMount && !reduced} mode="popLayout">
        {items.map((child, i) => (
          <Item
            key={child.key ?? i}
            className={as === 'div' ? undefined : 'list-none'}
            initial={reduced ? false : { opacity: 0, y: MOTION.offset }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -MOTION.offset }}
            transition={{
              duration: reduced ? 0 : MOTION.duration,
              ease: MOTION.ease,
              delay: reduced ? 0 : Math.min(i, MOTION.maxStaggered) * MOTION.stagger,
            }}
          >
            {child}
          </Item>
        ))}
      </AnimatePresence>
    </Tag>
  );
}

/** Anima altas, bajas y reordenamientos de una lista (auto-animate); se desactiva con reduced-motion. */
export function useAutoAnimateList<T extends HTMLElement>() {
  const reduced = useReducedMotion();
  const [ref, setEnabled] = useAutoAnimate<T>({ duration: 180, easing: 'ease-out' });
  useEffect(() => setEnabled(!reduced), [reduced, setEnabled]);
  return ref;
}
