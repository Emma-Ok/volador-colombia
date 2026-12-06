import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';
import { CollapsibleContent } from '@core/ui/primitives/collapsible';
import { MOTION } from '@core/ui/motion/MotionList';

export interface CollapseContentProps {
  /** Estado del `Collapsible` que lo contiene. */
  readonly open: boolean;
  readonly children: ReactNode;
  /** `false` mientras no deba animarse (p. ej. al aplicar el estado guardado tras la carga). */
  readonly animate?: boolean;
  readonly className?: string | undefined;
}

/**
 * Contenido de un `Collapsible` con altura animada (200ms ease-out). El contenedor de Radix siempre existe
 * (destino de `aria-controls`); los hijos se montan solo abiertos: cerrados no se enfocan ni se leen.
 */
export function CollapseContent({ open, children, animate = true, className }: CollapseContentProps) {
  const reduced = useReducedMotion();
  const still = reduced || !animate;
  return (
    <CollapsibleContent forceMount className={className}>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            // `overflow: hidden` solo mientras anima: abierto no recorta anillos de foco ni márgenes negativos.
            initial={still ? false : { height: 0, opacity: 0, overflow: 'hidden' }}
            animate={{ height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } }}
            exit={still ? { opacity: 0, transition: { duration: 0 } } : { height: 0, opacity: 0, overflow: 'hidden' }}
            transition={{ duration: still ? 0 : MOTION.duration, ease: MOTION.ease }}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </CollapsibleContent>
  );
}
