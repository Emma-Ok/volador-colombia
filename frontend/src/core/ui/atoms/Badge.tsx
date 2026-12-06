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
  default: 'border-zinc-200 bg-zinc-100 text-zinc-700',
  /** Código de formato (sistema de diseño): Geist Mono, zinc-100/zinc-700, borde zinc-200. */
  mono: 'border-zinc-200 bg-zinc-100 font-mono text-zinc-700',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  warning: 'border-amber-200 bg-amber-50 text-amber-800',
  danger: 'border-red-200 bg-red-50 text-red-700',
};

/** Badge del portal sobre la primitiva shadcn/ui. */
export function Badge({ variant = 'default', className, children }: BadgeProps) {
  return (
    <BadgePrimitive variant="outline" className={cn('rounded-md', variants[variant], className)}>
      {children}
    </BadgePrimitive>
  );
}
