import type { ReactNode } from 'react';
import { cn } from '@core/lib/cn';
import { containerClass } from '@core/ui/layout/container';

export interface ContainerProps {
  readonly className?: string;
  readonly children: ReactNode;
}

/** Equivalente React de `Container.astro` para las islas (mismas clases). */
export function Container({ className, children }: ContainerProps) {
  return <div className={cn(containerClass, className)}>{children}</div>;
}
