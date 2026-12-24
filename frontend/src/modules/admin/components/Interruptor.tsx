import { cn } from '@core/lib/cn';
import { focusRing } from '@core/ui/tokens';

export interface InterruptorProps {
  readonly id: string;
  readonly activo: boolean;
  readonly onCambiar: (activo: boolean) => void;
  readonly textos: { readonly activa: string; readonly inactiva: string };
  /** Qué enciende o apaga: es el nombre accesible y no cambia con el estado (eso lo dice `aria-checked`). */
  readonly nombre: string;
  readonly disabled?: boolean;
}

/**
 * Interruptor accesible (`role="switch"`): el estado va escrito al lado, no solo en el color. Ese texto es un
 * `<label>` para que también se pueda tocar; el nombre lo da `aria-label`, que manda sobre el `<label>`.
 */
export function Interruptor({ id, activo, onCambiar, textos, nombre, disabled = false }: InterruptorProps) {
  return (
    <div className="flex items-center gap-2">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={activo}
        aria-label={nombre}
        disabled={disabled}
        onClick={() => onCambiar(!activo)}
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150 disabled:opacity-50 motion-reduce:transition-none',
          // Zona táctil de 44px sin agrandar el dibujo.
          "before:absolute before:inset-x-0 before:-inset-y-[11px] before:content-['']",
          activo ? 'border-brand bg-brand' : 'border-line-control bg-surface-muted',
          focusRing,
        )}
      >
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
