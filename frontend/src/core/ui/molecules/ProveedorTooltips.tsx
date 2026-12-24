import type { ReactNode } from 'react';
import { TooltipProvider } from '@core/ui/primitives/tooltip';

/** Contexto de los tooltips de `IconButton` y `TaskRow`: uno por isla que los use. `espera` en ms. */
export function ProveedorTooltips({ espera = 0, children }: { readonly espera?: number; readonly children: ReactNode }) {
  return <TooltipProvider delayDuration={espera}>{children}</TooltipProvider>;
}
