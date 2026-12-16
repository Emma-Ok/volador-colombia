import { cn } from '@core/lib/cn';
import { Icon } from '@core/ui/icons/Icon';

export type CargandoTamano = 'sm' | 'md' | 'lg';

/** Texto por defecto para lectores de pantalla. */
export const TEXTO_CARGANDO = 'Cargando…';

const TAMANOS: Readonly<Record<CargandoTamano, string>> = { sm: 'size-4', md: 'size-5', lg: 'size-8' };

/** Solo el icono que gira (sin anunciar nada): para dentro de un botón, que ya lleva `aria-busy`. */
export function Giro({ tamano = 'sm', className }: { readonly tamano?: CargandoTamano; readonly className?: string }) {
  // `motion-safe`: con "reducir movimiento" el icono queda quieto (sigue diciendo que algo pasa).
  return <Icon name="loader" className={cn(TAMANOS[tamano], 'text-current motion-safe:animate-spin', className)} />;
}

export interface CargandoProps {
  readonly tamano?: CargandoTamano;
  /** Lo que se anuncia ("Cargando…" por defecto). */
  readonly etiqueta?: string;
  /** Muestra la etiqueta junto al icono (si no, solo la oyen los lectores de pantalla). */
  readonly conTexto?: boolean;
  readonly className?: string;
}

/** Indicador de carga accesible: `role="status"` + `aria-live="polite"` con el texto oculto o visible. */
export function Cargando({ tamano = 'md', etiqueta = TEXTO_CARGANDO, conTexto = false, className }: CargandoProps) {
  return (
    <span role="status" aria-live="polite" className={cn('inline-flex items-center gap-2 text-label text-ink-secondary', className)}>
      <Giro tamano={tamano} />
      <span className={conTexto ? undefined : 'sr-only'}>{etiqueta}</span>
    </span>
  );
}
