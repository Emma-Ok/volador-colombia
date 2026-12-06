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
    card: 'border-danger-line bg-red-600/5 hover:border-red-300',
    box: 'border-danger-line bg-surface text-danger',
    sub: 'text-ink-secondary',
  },
  neutral: {
    card: 'border-line bg-surface hover:border-line-strong',
    box: 'border-line bg-surface-subtle text-ink-secondary',
    sub: 'text-ink-subtle',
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
        <span className="line-clamp-2 text-sm leading-tight font-medium text-ink">{title}</span>
        <span className={cn('mt-0.5 line-clamp-2 text-xs leading-tight', t.sub)}>{description}</span>
      </span>
    </a>
  );
}
