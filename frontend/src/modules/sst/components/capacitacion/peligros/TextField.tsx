import { cn } from '@core/lib/cn';
import { Campo } from '@core/ui/molecules/Campo';

export interface TextFieldProps {
  readonly label: string;
  readonly hint?: string;
  readonly value: string;
  readonly maxLength: number;
  readonly onChange: (value: string) => void;
  /** Con él, el campo queda marcado como inválido. */
  readonly error?: string | undefined;
  readonly multiline?: boolean;
  /** Sin él, el campo es obligatorio. */
  readonly optionalLabel?: string;
  readonly autoComplete?: string;
  readonly placeholder?: string;
}

/** Texto de la identificación de peligros: una línea o varias. */
export function TextField({ label, hint, error, optionalLabel, multiline = false, autoComplete, onChange, ...resto }: TextFieldProps) {
  const obligatorio = optionalLabel ? undefined : true;
  return (
    <Campo etiqueta={label} opcional={optionalLabel} ayuda={hint} error={error}>
      {(control) =>
        multiline ? (
          <textarea
            {...control}
            {...resto}
            aria-required={obligatorio}
            rows={resto.placeholder ? 5 : 3}
            onChange={(e) => onChange(e.target.value)}
            className={cn(control.className, 'min-h-20 py-2 leading-snug')}
          />
        ) : (
          <input
            {...control}
            {...resto}
            type="text"
            aria-required={obligatorio}
            autoComplete={autoComplete}
            onChange={(e) => onChange(e.target.value)}
          />
        )
      }
    </Campo>
  );
}
