import { motion } from 'motion/react';
import type { ReactNode, Ref } from 'react';
import { cn } from '@core/lib/cn';
import { MOTION } from '@core/ui/motion/MotionList';
import { StatusDot, type StatusDotState } from '@core/ui/atoms/StatusDot';
import { Icon } from '@core/ui/icons/Icon';
import { Tooltip, TooltipContent, TooltipTrigger } from '@core/ui/primitives/tooltip';
import { focusRing } from '@core/ui/tokens';

export interface TaskRowProps {
  readonly id?: string | undefined;
  readonly title: string;
  /** Meta secundaria (tipo, código…): visible en móvil bajo el título. */
  readonly meta?: ReactNode;
  readonly state: StatusDotState;
  /** Estado para lectores de pantalla (p. ej. "Completado"). */
  readonly stateText: string;
  readonly busy?: boolean;
  /** Fila no disponible: atenuada y sin acción. */
  readonly disabled?: boolean;
  /**
   * Si se define, la fila es un enlace (navega a otra página) en vez de un botón. Deshabilitada, se muestra sin
   * enlace (`aria-disabled`).
   */
  readonly href?: string | undefined;
  /** Línea secundaria visible también en escritorio (p. ej. por qué está bloqueada). */
  readonly hint?: string | undefined;
  /** Seleccionada en la vista maestro-detalle. */
  readonly selected?: boolean;
  /** Abre un drawer (`aria-haspopup="dialog"`). */
  readonly opensDialog?: boolean;
  /** Muestra el título completo en un tooltip (escritorio, donde el título se trunca). Requiere `TooltipProvider`. */
  readonly tooltip?: boolean;
  readonly onSelect?: () => void;
  readonly buttonRef?: Ref<HTMLButtonElement>;
  /**
   * Si se define, el fondo de la fila seleccionada es un elemento compartido (`layoutId`) que se desliza entre
   * filas al cambiar la selección. Usa el mismo id en todas las filas de la lista.
   */
  readonly indicatorLayoutId?: string | undefined;
}

/**
 * Ítem compacto de tarea: `StatusDot`, título (2 líneas en móvil, truncado con tooltip en escritorio) y chevron.
 * Botón (abre un detalle en la misma página) o enlace (`href`: el detalle es otra página).
 * Sin texto de negocio: todo llega por props.
 */
/** Clases de la fila: actual (fondo + filete verde, salvo con indicador compartido), normal o deshabilitada. */
function claseFila(selected: boolean, sharedIndicator: boolean, disabled: boolean): string {
  return cn(
    'group relative isolate flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors',
    'disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-60',
    selected
      ? // Actual: fondo `surface-muted` + filete verde Volador a la izquierda (no depende solo del color de fondo).
        cn('text-ink', !sharedIndicator && 'bg-surface-muted shadow-[inset_3px_0_0_0_var(--color-brand)]')
      : cn('text-zinc-700', !disabled && 'hover:bg-surface-subtle hover:text-ink'),
    focusRing,
  );
}

type ContenidoProps = Pick<
  TaskRowProps,
  'title' | 'meta' | 'state' | 'stateText' | 'busy' | 'disabled' | 'hint' | 'selected' | 'indicatorLayoutId'
>;

function ContenidoFila({
  title,
  meta,
  state,
  stateText,
  busy = false,
  disabled = false,
  hint,
  selected = false,
  indicatorLayoutId,
}: ContenidoProps) {
  return (
    <>
      {selected && indicatorLayoutId !== undefined && (
        <motion.span
          aria-hidden="true"
          layoutId={indicatorLayoutId}
          transition={{ duration: MOTION.duration, ease: MOTION.ease }}
          className="absolute inset-0 -z-10 rounded-lg bg-surface-muted shadow-[inset_3px_0_0_0_var(--color-brand)]"
        />
      )}
      <StatusDot state={state} busy={busy} />
      <span className="min-w-0 flex-1">
        <span className={cn('line-clamp-2 desk:block desk:truncate', selected || state === 'next' ? 'font-medium' : '')}>{title}</span>
        {meta && <span className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-subtle desk:hidden">{meta}</span>}
        {hint && <span className="mt-0.5 block text-xs text-ink-subtle desk:truncate">{hint}</span>}
        <span className="sr-only">{`, ${stateText}`}</span>
      </span>
      {!disabled && <Icon name="chevron-right" className="text-ink-subtle transition-transform group-hover:translate-x-0.5 desk:hidden" />}
    </>
  );
}

/**
 * Ítem compacto de tarea: `StatusDot`, título (2 líneas en móvil, truncado con tooltip en escritorio) y chevron.
 * Botón (abre un detalle en la misma página) o enlace (`href`: el detalle es otra página).
 * Sin texto de negocio: todo llega por props.
 */
export function TaskRow(props: TaskRowProps) {
  const { id, title, state, disabled = false, href, selected = false, opensDialog = false, tooltip = false, onSelect, buttonRef } = props;
  const sharedIndicator = selected && props.indicatorLayoutId !== undefined;
  const className = claseFila(selected, sharedIndicator, disabled);
  const content = <ContenidoFila {...props} />;
  const row =
    href !== undefined ? (
      <FilaEnlace id={id} state={state} href={href} disabled={disabled} selected={selected} className={className}>
        {content}
      </FilaEnlace>
    ) : (
      <button
        ref={buttonRef}
        id={id}
        data-state={state}
        type="button"
        disabled={disabled}
        aria-haspopup={opensDialog ? 'dialog' : undefined}
        aria-current={selected ? 'true' : undefined}
        onClick={onSelect}
        className={className}
      >
        {content}
      </button>
    );

  if (!tooltip) return row;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{row}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={8} className="max-w-xs">
        {title}
      </TooltipContent>
    </Tooltip>
  );
}

/** Fila enlace (el detalle es otra página); deshabilitada, sin `href` y con `aria-disabled`. */
function FilaEnlace({
  id,
  state,
  href,
  disabled,
  selected,
  className,
  children,
}: Pick<TaskRowProps, 'id' | 'state'> & {
  readonly href: string;
  readonly disabled: boolean;
  readonly selected: boolean;
  readonly className: string;
  readonly children: ReactNode;
}) {
  return (
    <a
      id={id}
      data-state={state}
      href={disabled ? undefined : href}
      role={disabled ? 'link' : undefined}
      aria-disabled={disabled ? true : undefined}
      aria-current={selected ? 'page' : undefined}
      className={className}
    >
      {children}
    </a>
  );
}
