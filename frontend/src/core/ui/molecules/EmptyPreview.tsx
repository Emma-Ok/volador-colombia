import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Icon, type IconName } from '@core/ui/icons/Icon';

export interface EmptyPreviewProps {
  readonly title: string;
  readonly description?: string;
  /**
   * Enlace de respaldo. Solo si hay una URL real: se abre en pestaña nueva o, con `download`, se descarga con ese
   * nombre de archivo.
   */
  readonly action?: { readonly label: string; readonly href: string; readonly download?: string };
  readonly icon?: IconName;
  readonly className?: string | undefined;
}

/** Estado vacío de un visor: icono, motivo en una línea y, si existe, el enlace para abrir fuera. Llena su contenedor. */
export function EmptyPreview({ title, description, action, icon = 'file-text', className }: EmptyPreviewProps) {
  return (
    <div
      role="status"
      className={cn('flex size-full flex-col items-center justify-center gap-2 px-6 py-6 text-center', className)}
    >
      <span className="flex size-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500">
        <Icon name={icon} className="size-5" />
      </span>
      <p className="max-w-xs text-sm font-medium text-balance text-zinc-900">{title}</p>
      {description && <p className="max-w-xs text-xs text-pretty text-zinc-500">{description}</p>}
      {action &&
        (action.download === undefined ? (
          <Button href={action.href} external variant="outline" size="sm" icon="external" iconPosition="end" className="mt-1">
            {action.label}
          </Button>
        ) : (
          <Button href={action.href} download={action.download} variant="outline" size="sm" icon="download" className="mt-1">
            {action.label}
          </Button>
        ))}
    </div>
  );
}
