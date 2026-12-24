import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@core/lib/cn';
import { Icon, type IconName } from '@core/ui/icons/Icon';

export type TonoAviso = 'warning' | 'danger' | 'neutral';

export interface AvisoProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title' | 'children'> {
  readonly tono?: TonoAviso;
  /** `null`: sin icono. */
  readonly icono?: IconName | null;
  readonly titulo?: string | undefined;
  readonly children?: ReactNode;
  /** Botón o enlace a la derecha (en el celular baja si no cabe). */
  readonly accion?: ReactNode;
}

const tonos: Readonly<Record<TonoAviso, string>> = {
  warning: 'border-warning-line bg-warning-soft text-warning',
  danger: 'border-danger-line bg-danger-soft text-danger',
  neutral: 'border-line bg-surface-subtle text-ink-secondary',
};

/**
 * Recuadro con algo que la persona debe saber en esta pantalla. Con `role="status"` (o `"alert"` si es urgente) se
 * anuncia cuando aparece; sin `role`, para lo que ya venía en la página.
 */
export function Aviso({ tono = 'warning', icono = 'alert', titulo, children, accion, className, ...resto }: Readonly<AvisoProps>) {
  return (
    <div
      {...resto}
      className={cn(
        'flex flex-wrap gap-x-2 gap-y-2 rounded-lg border px-3 py-2 text-label',
        accion ? 'items-center' : 'items-start',
        tonos[tono],
        className,
      )}
    >
      {icono && <Icon name={icono} className={cn('size-4 shrink-0', !accion && 'mt-0.5')} />}
      <div className="min-w-0 flex-1 text-pretty">
        {titulo && <p className="font-medium">{titulo}</p>}
        {children}
      </div>
      {accion}
    </div>
  );
}
