import type { ReactElement, ReactNode } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@core/ui/primitives/popover';

export interface DesplegableProps {
  readonly abierto: boolean;
  readonly onCambio: (abierto: boolean) => void;
  /** El `<button>` que lo abre: recibe los `aria-*` y el foco al cerrar. */
  readonly boton: ReactElement;
  /** Nombre accesible del panel. */
  readonly etiqueta: string;
  readonly children: ReactNode;
}

/** Panel flotante junto a su botón (la campana): Escape y clic fuera lo cierran. Para una decisión, `Modal`. */
export function Desplegable({ abierto, onCambio, boton, etiqueta, children }: Readonly<DesplegableProps>) {
  return (
    <Popover open={abierto} onOpenChange={onCambio}>
      <PopoverTrigger asChild>{boton}</PopoverTrigger>
      <PopoverContent aria-label={etiqueta}>{children}</PopoverContent>
    </Popover>
  );
}
