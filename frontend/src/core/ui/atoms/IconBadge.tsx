import { cn } from '@core/lib/cn';
import { Icon, type IconName } from '@core/ui/icons/Icon';

export type IconBadgeTone = 'neutral' | 'success' | 'danger';

export interface IconBadgeProps {
  readonly icon: IconName;
  readonly tone?: IconBadgeTone;
  readonly className?: string;
}

const tones: Record<IconBadgeTone, string> = {
  neutral: 'border-line bg-surface-subtle text-zinc-700',
  success: 'border-success-line bg-success-soft text-success',
  danger: 'border-danger-line bg-danger-soft text-danger',
};

/** Contenedor de icono 36px (decorativo): acompaña títulos de tarjetas y secciones. */
export function IconBadge({ icon, tone = 'neutral', className }: IconBadgeProps) {
  return (
    <span
      aria-hidden="true"
      className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg border', tones[tone], className)}
    >
      <Icon name={icon} className="size-5" />
    </span>
  );
}
