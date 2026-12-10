import { cn } from '@core/lib/cn';
import { focusRing } from '@core/ui/tokens';

export interface InterruptorProps {
  readonly id: string;
  readonly activo: boolean;
  readonly onCambiar: (activo: boolean) => void;
  readonly textos: { readonly activa: string; readonly inactiva: string };
  /** De qué es el interruptor, cuando hay varios en la pantalla (nombre accesible). */
  readonly nombre?: string;
  readonly disabled?: boolean;
}

/** Interruptor accesible (`role="switch"`): el estado va escrito al lado, no solo en el color. */
export function Interruptor({ id, activo, onCambiar, textos, nombre, disabled = false }: InterruptorProps) {
  return (
    <div className="flex items-center gap-2">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={activo}
        disabled={disabled}
        onClick={() => onCambiar(!activo)}
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150 disabled:opacity-50 motion-reduce:transition-none',
          activo ? 'border-brand bg-brand' : 'border-line-control bg-surface-muted',
          focusRing,
        )}
      >
        <span className="sr-only">{nombre ? `${nombre}: ${textos.activa}` : textos.activa}</span>
        <span
          aria-hidden="true"
          className={cn(
            'inline-block size-4 rounded-full bg-white shadow transition-transform duration-150 motion-reduce:transition-none',
            activo ? 'translate-x-6' : 'translate-x-1 ring-1 ring-line-control',
          )}
        />
      </button>
      <label htmlFor={id} className={cn('text-label font-medium', activo ? 'text-success' : 'text-ink-secondary')}>
        {activo ? textos.activa : textos.inactiva}
      </label>
    </div>
  );
}
