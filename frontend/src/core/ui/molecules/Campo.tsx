import { useId, type ReactNode } from 'react';
import { cn } from '@core/lib/cn';
import { fieldControl, fieldError, fieldHint, fieldLabel } from '@core/ui/tokens';

/** Lo que recibe el control (input, select o textarea): se esparce tal cual, `<input {...control} />`. */
export interface ControlDeCampo {
  readonly id: string;
  readonly className: string;
  readonly 'aria-invalid': true | undefined;
  readonly 'aria-describedby': string | undefined;
}

export interface CampoProps {
  /** Id del control, si alguien lo busca (foco al primer error). Sin valor, uno propio. */
  readonly id?: string;
  readonly etiqueta: ReactNode;
  /** Marca a la derecha de la etiqueta ("Opcional"). */
  readonly opcional?: string | undefined;
  readonly ayuda?: string | undefined;
  /** Ayuda debajo del control: solo para campos lado a lado, que arriba quedarían desalineados. */
  readonly ayudaAbajo?: boolean;
  readonly error?: string | undefined;
  /** Anuncia el error al aparecer. Solo si nadie mueve el foco al campo; si no, se oiría dos veces. */
  readonly anunciarError?: boolean;
  readonly children: (control: ControlDeCampo) => ReactNode;
}

/** Etiqueta con su marca de "Opcional", si la lleva. */
function Etiqueta({ id, etiqueta, opcional }: Pick<CampoProps, 'etiqueta' | 'opcional'> & { readonly id: string }) {
  return (
    <label htmlFor={id} className={cn(fieldLabel, opcional && 'flex items-baseline justify-between gap-2')}>
      {etiqueta}
      {opcional && <span className="text-caption font-normal text-ink-subtle">{opcional}</span>}
    </label>
  );
}

/**
 * Campo de formulario (DESIGN.md): etiqueta, ayuda, control y error. Entrega al control su `id`, las clases de
 * `fieldControl` y los `aria-*` que lo enlazan con la ayuda y el error, para que no dependan de cada formulario.
 */
export function Campo({ id: idFijo, etiqueta, opcional, ayuda, ayudaAbajo, error, anunciarError, children }: CampoProps) {
  const idPropio = useId();
  const id = idFijo ?? idPropio;
  const pista = ayuda && (
    <p id={`${id}-ayuda`} className={fieldHint}>
      {ayuda}
    </p>
  );
  const descrito = [ayuda && `${id}-ayuda`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Etiqueta id={id} etiqueta={etiqueta} opcional={opcional} />
      {!ayudaAbajo && pista}
      {children({
        id,
        className: fieldControl,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': descrito || undefined,
      })}
      {ayudaAbajo && pista}
      {error && (
        <p id={`${id}-error`} role={anunciarError ? 'alert' : undefined} className={fieldError}>
          {error}
        </p>
      )}
    </div>
  );
}
