import { useState, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { cn } from '@core/lib/cn';
import { Icon } from '@core/ui/icons/Icon';
import { CollapseContent } from '@core/ui/motion/CollapseContent';
import { Collapsible, CollapsibleTrigger } from '@core/ui/primitives/collapsible';
import { focusRing } from '@core/ui/tokens';

export interface PlegableProps {
  readonly titulo: ReactNode;
  /** Texto junto a la flecha, según esté abierto o no. */
  readonly accion?: { readonly abrir: string; readonly cerrar: string };
  readonly children: ReactNode;
}

/** Bloque con borde que empieza cerrado; toda la fila del título lo abre (≥ 44px). Los `data-*` van a la raíz. */
export function Plegable({ titulo, accion, children, ...raiz }: Readonly<PlegableProps>) {
  const [abierto, setAbierto] = useState(false);
  return (
    <Collapsible {...raiz} open={abierto} onOpenChange={setAbierto} className="rounded-lg border border-line">
      <CollapsibleTrigger
        className={cn('flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left', focusRing)}
      >
        <span className="flex items-center gap-2 text-sm font-medium text-ink">{titulo}</span>
        <span className="flex shrink-0 items-center gap-1 text-xs text-ink-subtle">
          {accion && (abierto ? accion.cerrar : accion.abrir)}
          <Icon
            name="chevron-down"
            className={cn('size-4 transition-transform duration-200 motion-reduce:transition-none', abierto && 'rotate-180')}
          />
        </span>
      </CollapsibleTrigger>
      <CollapseContent open={abierto}>{children}</CollapseContent>
    </Collapsible>
  );
}

export interface SeccionPlegableProps extends Omit<ComponentProps<'section'>, 'children'> {
  readonly abierta: boolean;
  readonly onCambio: (abierta: boolean) => void;
  readonly idTitulo: string;
  /** El `<button>` del encabezado: recibe `aria-expanded` y `aria-controls`. */
  readonly boton: ReactElement;
  readonly classNameContenido?: string;
  readonly children: ReactNode;
}

/** `<section>` con su `<h2>` como botón, para listas largas (el panel lateral del recorrido). */
export function SeccionPlegable(props: Readonly<SeccionPlegableProps>) {
  const { abierta, onCambio, idTitulo, boton, classNameContenido, children, ...section } = props;
  return (
    <Collapsible open={abierta} onOpenChange={onCambio} asChild>
      <section aria-labelledby={idTitulo} {...section}>
        <h2 id={idTitulo}>
          <CollapsibleTrigger asChild>{boton}</CollapsibleTrigger>
        </h2>
        <CollapseContent open={abierta} className={classNameContenido}>
          {children}
        </CollapseContent>
      </section>
    </Collapsible>
  );
}
