import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@core/lib/cn';
import { Giro } from '@core/ui/atoms/Cargando';
import { Icon, type IconName } from '@core/ui/icons/Icon';
import { buttonVariants } from '@core/ui/primitives/button';
import { focusRing, pressable } from '@core/ui/tokens';

export type ButtonVariant = 'primary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonBaseProps {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly icon?: IconName;
  readonly iconPosition?: 'start' | 'end';
  /** Solo para el CTA principal dentro de un drawer (única excepción de ancho completo). */
  readonly fullWidth?: boolean;
  readonly className?: string;
  readonly children: ReactNode;
}

type NativeButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, keyof ButtonBaseProps>;
type NativeAnchorProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof ButtonBaseProps | 'href'>;

export interface ButtonAsButtonProps extends ButtonBaseProps, NativeButtonProps {
  readonly href?: undefined;
  /** React 19: `ref` es una prop más (p. ej. para mover el foco al otro botón de una barra). */
  readonly ref?: Ref<HTMLButtonElement> | undefined;
  /**
   * Acción en curso: el botón queda deshabilitado (sin doble envío), con `aria-busy` y el spinner en lugar del
   * icono. Para acciones asíncronas con su propio estado, `BotonConCarga`.
   */
  readonly cargando?: boolean | undefined;
}

export interface ButtonAsLinkProps extends ButtonBaseProps, NativeAnchorProps {
  readonly href: string;
  /** Abre en pestaña nueva con `rel="noopener noreferrer"`. */
  readonly external?: boolean;
}

export type ButtonProps = ButtonAsButtonProps | ButtonAsLinkProps;

const variantMap = {
  primary: 'default',
  outline: 'outline',
  ghost: 'ghost',
  danger: 'destructive',
} as const satisfies Record<ButtonVariant, string>;

/** Escritorio: `h-10` (acciones) y `h-9` (listas). Táctil: 44px, el mínimo del principio "pulgar primero". */
const sizes: Record<ButtonSize, string> = {
  sm: 'h-11 px-3 desk:h-8',
  md: 'h-11 px-4 desk:h-9',
  lg: 'h-11 px-4 desk:h-10',
};

function classesFor({ variant = 'primary', size = 'md', fullWidth = false, className }: ButtonBaseProps): string {
  return cn(
    buttonVariants({ variant: variantMap[variant] }),
    'cursor-pointer rounded-lg font-medium aria-disabled:pointer-events-none aria-disabled:opacity-50',
    pressable,
    focusRing,
    // Borde `line-strong`: el contorno se distingue a pleno sol sin competir con el primario.
    variant === 'outline' && 'border-line-strong bg-surface text-ink shadow-none hover:border-zinc-400 hover:bg-surface-subtle',
    variant === 'ghost' && 'hover:shadow-none',
    // Rojo sólido siempre: hover y press un tono más oscuro (sin alfa, que lo lavaba).
    variant === 'danger' && 'bg-danger-solid text-white hover:bg-red-700 active:bg-red-800',
    sizes[size],
    fullWidth && 'w-full',
    className,
  );
}

function Content({ icon, iconPosition = 'start', children, cargando = false }: ButtonBaseProps & { readonly cargando?: boolean }) {
  if (cargando) {
    return (
      <>
        <Giro />
        <span className="min-w-0 truncate">{children}</span>
      </>
    );
  }
  const iconEl = icon ? <Icon name={icon} /> : null;
  return (
    <>
      {iconPosition === 'start' && iconEl}
      <span className="min-w-0 truncate">{children}</span>
      {iconPosition === 'end' && iconEl}
    </>
  );
}

/** Botón del portal: envoltorio fino sobre la primitiva shadcn/ui (`buttonVariants`), como `<button>` o `<a>`. */
export function Button(props: ButtonProps) {
  if (props.href !== undefined) {
    const { variant, size, icon, iconPosition, fullWidth, className, children, external, href, ...rest } = props;
    const base = { variant, size, icon, iconPosition, fullWidth, className, children } as ButtonBaseProps;
    const externalAttrs = external ? { target: '_blank', rel: 'noopener noreferrer' } : {};
    return (
      <a href={href} data-slot="button" className={classesFor(base)} {...externalAttrs} {...rest}>
        <Content {...base} />
      </a>
    );
  }
  const { variant, size, icon, iconPosition, fullWidth, className, children, type = 'button', cargando = false, disabled, ...rest } = props;
  const base = { variant, size, icon, iconPosition, fullWidth, className, children } as ButtonBaseProps;
  return (
    <button
      type={type}
      data-slot="button"
      className={classesFor(base)}
      disabled={disabled === true || cargando}
      aria-busy={cargando || undefined}
      data-cargando={cargando || undefined}
      {...rest}
    >
      <Content {...base} cargando={cargando} />
    </button>
  );
}
