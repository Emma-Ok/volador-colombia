import { cn } from '@core/lib/cn';
import { Icon, type IconName } from '@core/ui/icons/Icon';
import { focusRing, pressable } from '@core/ui/tokens';

export type ActionCardTone = 'danger' | 'neutral';

export interface ActionCardProps {
  readonly href: string;
  readonly title: string;
  readonly description: string;
  readonly icon: IconName;
  /** `danger`: acceso prioritario (borde, fondo al 5% e icono rojos). */
  readonly tone?: ActionCardTone;
  readonly className?: string | undefined;
}

/** Sobre el tinte rojo al 5%, zinc-500 baja de 4.5:1: el subtítulo `danger` usa zinc-600 (AA). */
const tones: Record<ActionCardTone, { readonly card: string; readonly box: string; readonly sub: string }> = {
  danger: {
    card: 'border-red-200 bg-red-600/5 hover:border-red-300',
    box: 'border-red-200 bg-white text-red-600',
    sub: 'text-zinc-600',
  },
  neutral: {
    card: 'border-zinc-200 bg-white hover:border-zinc-300',
    box: 'border-zinc-200 bg-zinc-50 text-zinc-600',
    sub: 'text-zinc-500',
  },
};

/**
 * Tarjeta de acción compacta (56–64px): icono en caja de 32px, título `text-sm` y subtítulo `text-xs`.
 * Hover: sube 1px con sombra xs; press: escala .98 (sin movimiento con reduced-motion).
 */
export function ActionCard({ href, title, description, icon, tone = 'neutral', className }: ActionCardProps) {
  const t = tones[tone];
  return (
    <a
      href={href}
      title={`${title}: ${description}`}
      className={cn('flex min-h-14 min-w-0 items-center gap-2 rounded-md border px-2 py-2', t.card, pressable, focusRing, className)}
    >
      <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-md border', t.box)}>
        <Icon name={icon} />
      </span>
      {/* Un llamado a la acción no se recorta: título y subtítulo se ajustan (máx. 2 líneas). */}
      <span className="min-w-0">
        <span className="line-clamp-2 text-sm leading-tight font-medium text-zinc-900">{title}</span>
        <span className={cn('mt-0.5 line-clamp-2 text-xs leading-tight', t.sub)}>{description}</span>
      </span>
    </a>
  );
}
