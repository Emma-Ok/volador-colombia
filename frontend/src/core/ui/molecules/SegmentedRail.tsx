import { cn } from '@core/lib/cn';
import { focusRing } from '@core/ui/tokens';

export interface RailItem {
  readonly id: string;
  readonly order: number;
  /** Nombre corto del paso. */
  readonly label: string;
  /** Contador en mono, p. ej. "2/4". */
  readonly meta: string;
  readonly done: boolean;
}

export interface SegmentedRailProps {
  readonly items: readonly RailItem[];
  readonly activeId: string;
  readonly onSelect: (id: string) => void;
  readonly ariaLabel: string;
  /** Prefijo accesible del número (p. ej. "Paso"). */
  readonly orderLabel: string;
  readonly className?: string;
}

/**
 * Selector de pasos segmentado (móvil): fijo arriba al hacer scroll. Cada segmento muestra el nombre corto y
 * el contador en mono; el activo es una pastilla blanca. Desde `desk` se oculta (la barra lateral agrupa los pasos).
 */
export function SegmentedRail({ items, activeId, onSelect, ariaLabel, orderLabel, className }: SegmentedRailProps) {
  return (
    <nav
      aria-label={ariaLabel}
      className={cn('sticky top-0 z-20 -mx-5 bg-zinc-50/95 px-5 py-2 backdrop-blur md:-mx-8 md:px-8 desk:hidden', className)}
    >
      <ol className="grid grid-flow-col auto-cols-fr gap-1 rounded-xl border border-line bg-surface-muted p-1">
        {items.map((item) => {
          const active = item.id === activeId;
          return (
            <li key={item.id} className="min-w-0">
              <button
                type="button"
                aria-current={active ? 'step' : undefined}
                onClick={() => onSelect(item.id)}
                className={cn(
                  'flex min-h-11 w-full cursor-pointer flex-col items-center justify-center rounded-lg px-1 py-1 text-center transition-colors',
                  active ? 'bg-surface text-ink shadow-xs' : 'text-ink-secondary hover:text-ink',
                  focusRing,
                )}
              >
                <span className="max-w-full truncate text-[0.8125rem] font-medium">
                  <span className="sr-only">{`${orderLabel} ${item.order}: `}</span>
                  {item.label}
                </span>
                <span className={cn('font-mono text-[0.6875rem] tabular-nums', item.done ? 'text-success' : 'text-ink-secondary')}>
                  {item.meta}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
