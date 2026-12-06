import { cn } from '@core/lib/cn';
import { Icon } from '@core/ui/icons/Icon';

export interface StepStripItem {
  /** Id estable (clave de React). */
  readonly id: string;
  readonly title: string;
  readonly description?: string | undefined;
}

export interface StepStripProps {
  readonly items: ReadonlyArray<StepStripItem>;
  readonly className?: string | undefined;
  /** Nombre accesible de la lista (p. ej. el id de su encabezado vía `aria-labelledby`). */
  readonly labelledBy?: string | undefined;
}

/** `01`, `02`… El orden ya lo anuncia el `<ol>`: la cifra es solo visual. */
function ordinal(index: number): string {
  return String(index + 1).padStart(2, '0');
}

/**
 * Proceso corto en pasos numerados (`<ol>`): vertical y compacto en móvil, horizontal desde `sm` con un
 * separador `ChevronRight`. Sin scroll horizontal a 360px: los títulos se ajustan en varias líneas.
 */
export function StepStrip({ items, className, labelledBy }: StepStripProps) {
  return (
    <ol
      aria-labelledby={labelledBy}
      className={cn('flex flex-col divide-y divide-zinc-100 sm:flex-row sm:items-start sm:gap-3 sm:divide-y-0', className)}
    >
      {items.map((item, index) => (
        <li key={item.id} className="flex min-w-0 items-start gap-3 py-2.5 first:pt-0 last:pb-0 sm:flex-1 sm:py-0">
          <div className="flex min-w-0 flex-1 items-baseline gap-3 sm:flex-col sm:items-start sm:gap-1">
            <span aria-hidden="true" className="w-5 shrink-0 font-mono text-xs text-zinc-500 tabular-nums">
              {ordinal(index)}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-pretty text-zinc-900">{item.title}</p>
              {item.description && <p className="mt-0.5 text-xs text-pretty text-zinc-500">{item.description}</p>}
            </div>
          </div>
          {index < items.length - 1 && <Icon name="chevron-right" className="mt-5 hidden text-zinc-300 sm:block" />}
        </li>
      ))}
    </ol>
  );
}
