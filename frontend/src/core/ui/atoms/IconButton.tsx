import type { ButtonHTMLAttributes, Ref } from 'react';
import { cn } from '@core/lib/cn';
import { Icon, type IconName } from '@core/ui/icons/Icon';
import { Tooltip, TooltipContent, TooltipTrigger } from '@core/ui/primitives/tooltip';
import { focusRing, pressable } from '@core/ui/tokens';

export type IconButtonTone = 'neutral' | 'danger' | 'primary';

interface IconButtonBase {
  readonly icon: IconName;
  /** Nombre accesible y texto del tooltip. */
  readonly label: string;
  readonly tone?: IconButtonTone;
  readonly tooltipSide?: 'top' | 'right' | 'bottom' | 'left';
  readonly className?: string | undefined;
  /** Contenido extra (p. ej. un badge) dentro del botón. */
  readonly badge?: string | undefined;
}

export interface IconButtonAsButton extends IconButtonBase, Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'className'> {
  readonly href?: undefined;
  readonly buttonRef?: Ref<HTMLButtonElement>;
}

export interface IconButtonAsLink extends IconButtonBase {
  readonly href: string;
}

export type IconButtonProps = IconButtonAsButton | IconButtonAsLink;

const tones: Record<IconButtonTone, string> = {
  neutral: 'border-line bg-surface text-ink-secondary hover:text-ink',
  danger: 'border-danger-line bg-red-600/5 text-danger hover:border-red-300',
  primary: 'border-ink bg-ink text-white',
};

/** Botón (o enlace) cuadrado con icono y tooltip: 44px en táctil y 40px en escritorio. Requiere `TooltipProvider`. */
export function IconButton(props: IconButtonProps) {
  const { icon, label, tone = 'neutral', tooltipSide = 'right', className, badge } = props;
  const classes = cn(
    'relative flex size-11 shrink-0 cursor-pointer desk:size-10 items-center justify-center rounded-lg border disabled:cursor-not-allowed disabled:opacity-50',
    tones[tone],
    pressable,
    focusRing,
    className,
  );
  const content = (
    <>
      <Icon name={icon} />
      {badge && (
        <span
          aria-hidden="true"
          className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full border border-white bg-ink px-1 font-mono text-[0.625rem] leading-none text-white tabular-nums"
        >
          {badge}
        </span>
      )}
    </>
  );
  let trigger;
  if (props.href !== undefined) {
    trigger = (
      <a href={props.href} aria-label={label} className={classes}>
        {content}
      </a>
    );
  } else {
    const {
      icon: _i,
      label: _l,
      tone: _t,
      tooltipSide: _s,
      className: _c,
      badge: _b,
      href: _h,
      buttonRef,
      type = 'button',
      ...rest
    } = props;
    trigger = (
      <button ref={buttonRef} type={type} aria-label={label} className={classes} {...rest}>
        {content}
      </button>
    );
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>{trigger}</TooltipTrigger>
      <TooltipContent side={tooltipSide} sideOffset={8}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}
