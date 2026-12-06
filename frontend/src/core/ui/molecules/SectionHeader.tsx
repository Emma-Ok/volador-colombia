import type { ReactNode } from 'react';
import { cn } from '@core/lib/cn';
import { IconBadge, type IconBadgeTone } from '@core/ui/atoms/IconBadge';
import type { IconName } from '@core/ui/icons/Icon';

export interface SectionHeaderProps {
  readonly id?: string;
  readonly title: string;
  readonly description?: string | undefined;
  readonly aside?: ReactNode;
  readonly as?: 'h1' | 'h2' | 'h3';
  readonly icon?: IconName | undefined;
  readonly iconTone?: IconBadgeTone | undefined;
  readonly size?: 'page' | 'section';
  readonly className?: string;
}

const titleSizes = {
  page: 'text-2xl sm:text-3xl',
  section: 'text-lg',
} as const;

/** Encabezado de página o sección: título semibold con tracking cerrado, descripción zinc-600 e IconBadge opcional. */
export function SectionHeader({
  id,
  title,
  description,
  aside,
  as: Heading = 'h2',
  icon,
  iconTone,
  size = 'section',
  className,
}: SectionHeaderProps) {
  return (
    <header className={cn('min-w-0', className)}>
      {icon && <IconBadge icon={icon} tone={iconTone ?? 'neutral'} className="mb-4" />}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Heading id={id} className={cn('font-semibold tracking-tight text-zinc-900 text-balance', titleSizes[size])}>
          {title}
        </Heading>
        {aside}
      </div>
      {description && (
        <p className={cn('mt-2 max-w-prose text-zinc-600', size === 'section' && 'text-sm')}>{description}</p>
      )}
    </header>
  );
}
