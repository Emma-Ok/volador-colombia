import type { ReactNode } from 'react';
import { cn } from '@core/lib/cn';
import { Container } from '@core/ui/layout/Container';

export interface ActionDockProps {
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * Barra de acción principal. Móvil: fija abajo (zona del pulgar), respeta `safe-area-inset-bottom`.
 * Escritorio (`desk`): estática al pie de la barra lateral.
 */
export function ActionDock({ children, className }: ActionDockProps) {
  return (
    <div
      className={cn(
        'fixed inset-x-0 bottom-0 z-30 border-t border-zinc-200 bg-white/95 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] backdrop-blur',
        'desk:static desk:border-0 desk:bg-transparent desk:p-0 desk:backdrop-blur-none',
        className,
      )}
    >
      <Container className="flex items-center gap-3 desk:px-0">{children}</Container>
    </div>
  );
}
