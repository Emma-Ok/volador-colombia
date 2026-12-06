import type { ReactNode } from 'react';
import { cn } from '@core/lib/cn';
import { Badge as BadgePrimitive } from '@core/ui/primitives/badge';

export type BadgeVariant = 'default' | 'mono' | 'success' | 'warning' | 'danger';

export interface BadgeProps {
  readonly variant?: BadgeVariant;
  readonly className?: string;
  readonly children: ReactNode;
}

const variants: Record<BadgeVariant, string> = {
  default: 'border-line bg-surface-muted text-zinc-700',
  /** Código de formato (sistema de diseño): Geist Mono, zinc-100/zinc-700, borde zinc-200. */
  mono: 'border-line bg-surface-muted font-mono text-zinc-700',
  success: 'border-success-line bg-success-soft text-success',
  warning: 'border-warning-line bg-warning-soft text-warning',
  danger: 'border-danger-line bg-danger-soft text-danger',
};

/** Badge del portal sobre la primitiva shadcn/ui. */
export function Badge({ variant = 'default', className, children }: BadgeProps) {
  return (
    <BadgePrimitive variant="outline" className={cn('rounded-md', variants[variant], className)}>
      {children}
    </BadgePrimitive>
  );
}
