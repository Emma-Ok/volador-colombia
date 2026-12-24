import type { ComponentProps } from 'react';
import { cn } from '@core/lib/cn';
import { Progress } from '@core/ui/primitives/progress';
import { progressDone, progressFill, progressTrack } from '@core/ui/tokens';

export interface ProgresoProps extends Omit<ComponentProps<typeof Progress>, 'children' | 'max'> {
  /** De 0 a 100; `null` mientras no se conoce. */
  readonly value: number | null;
  /** Relleno verde de "completado". */
  readonly completo?: boolean;
}

/** Barra de progreso (DESIGN.md): siempre con `aria-label` o `aria-labelledby`. */
export function Progreso({ completo = false, className, ...props }: Readonly<ProgresoProps>) {
  return <Progress className={cn(progressTrack, completo ? progressDone : progressFill, className)} {...props} />;
}
