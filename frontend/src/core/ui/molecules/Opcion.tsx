import type { InputHTMLAttributes, ReactNode } from 'react';
import { cn } from '@core/lib/cn';
import { choiceChecked, choiceIdle, fieldHint } from '@core/ui/tokens';

export interface OpcionProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className' | 'children' | 'checked'> {
  readonly tipo: 'radio' | 'checkbox';
  readonly checked: boolean;
  /** Texto de la opción. */
  readonly children: ReactNode;
  /** Explicación debajo del texto, que pasa a ser el título. */
  readonly ayuda?: string;
  /** Clases de la tarjeta (p. ej. `text-body`). */
  readonly className?: string | undefined;
}

/**
 * Opción en tarjeta (DESIGN.md): toda la tarjeta se toca (≥ 44px) y el radio o la casilla nativos quedan visibles.
 * Va dentro de un `<fieldset>` con su `<legend>`; los demás atributos van al `<input>`.
 */
export function Opcion({ tipo, checked, children, ayuda, className, disabled = false, ...input }: Readonly<OpcionProps>) {
  return (
    <label
      className={cn(
        'flex min-h-11 items-start gap-3 rounded-lg border bg-surface px-3 py-2.5 text-label text-ink',
        'transition-colors duration-150 motion-reduce:transition-none',
        'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus has-[:focus-visible]:ring-offset-2',
        checked ? choiceChecked : choiceIdle,
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
        className,
      )}
    >
      <input
        {...input}
        type={tipo}
        checked={checked}
        disabled={disabled}
        // Centrado con la primera línea del texto, sea de 14 o de 16px.
        className="mt-[calc((1lh-1rem)/2)] size-4 shrink-0 accent-ink focus:outline-none"
      />
      {ayuda ? (
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="font-medium">{children}</span>
          <span className={fieldHint}>{ayuda}</span>
        </span>
      ) : (
        <span className="min-w-0 text-pretty">{children}</span>
      )}
    </label>
  );
}
