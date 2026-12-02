import { motion } from 'motion/react';
import type { ReactNode, Ref } from 'react';
import { cn } from '@core/lib/cn';
import { MOTION } from '@core/ui/motion/MotionList';
import { StatusDot, type StatusDotState } from '@core/ui/atoms/StatusDot';
import { Icon } from '@core/ui/icons/Icon';
import { Tooltip, TooltipContent, TooltipTrigger } from '@core/ui/primitives/tooltip';
import { focusRing } from '@core/ui/tokens';

export interface TaskRowProps {
  readonly id?: string;
  readonly title: string;
  /** Meta secundaria (tipo, código…): visible en móvil bajo el título. */
  readonly meta?: ReactNode;
  readonly state: StatusDotState;
  /** Estado para lectores de pantalla (p. ej. "Completado"). */
  readonly stateText: string;
  readonly busy?: boolean;
  /** Fila no disponible: atenuada y sin acción. */
  readonly disabled?: boolean;
  /** Seleccionada en la vista maestro-detalle. */
  readonly selected?: boolean;
  /** Abre un drawer (`aria-haspopup="dialog"`). */
  readonly opensDialog?: boolean;
  /** Muestra el título completo en un tooltip (escritorio, donde el título se trunca). Requiere `TooltipProvider`. */
  readonly tooltip?: boolean;
  readonly onSelect: () => void;
  readonly buttonRef?: Ref<HTMLButtonElement>;
  /**
   * Si se define, el fondo de la fila seleccionada es un elemento compartido (`layoutId`) que se desliza entre
   * filas al cambiar la selección. Usa el mismo id en todas las filas de la lista.
   */
  readonly indicatorLayoutId?: string | undefined;
}

/**
 * Ítem compacto de tarea: `StatusDot`, título (2 líneas en móvil, truncado con tooltip en escritorio) y chevron.
 * Sin texto de negocio: todo llega por props.
 */
export function TaskRow({
  id,
  title,
  meta,
  state,
  stateText,
  busy = false,
  disabled = false,
  selected = false,
  opensDialog = false,
  tooltip = false,
  onSelect,
  buttonRef,
  indicatorLayoutId,
}: TaskRowProps) {
  const sharedIndicator = selected && indicatorLayoutId !== undefined;
  const row = (
    <button
      ref={buttonRef}
      id={id}
      type="button"
      disabled={disabled}
      aria-haspopup={opensDialog ? 'dialog' : undefined}
      aria-current={selected ? 'true' : undefined}
      onClick={onSelect}
      className={cn(
        'group relative isolate flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-50',
        selected
          ? cn('text-zinc-900', !sharedIndicator && 'bg-zinc-100')
          : 'text-zinc-700 enabled:hover:bg-zinc-100/70 enabled:hover:text-zinc-900',
        focusRing,
      )}
    >
      {sharedIndicator && (
        <motion.span
          aria-hidden="true"
          layoutId={indicatorLayoutId}
          transition={{ duration: MOTION.duration, ease: MOTION.ease }}
          className="absolute inset-0 -z-10 rounded-lg bg-zinc-100"
        />
      )}
      <StatusDot state={state} busy={busy} />
      <span className="min-w-0 flex-1">
        <span className={cn('line-clamp-2 desk:block desk:truncate', selected || state === 'next' ? 'font-medium' : '')}>
          {title}
        </span>
        {meta && <span className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-500 desk:hidden">{meta}</span>}
        <span className="sr-only">{`, ${stateText}`}</span>
      </span>
      {!disabled && (
        <Icon name="chevron-right" className="text-zinc-400 transition-transform group-hover:translate-x-0.5 desk:hidden" />
      )}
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
