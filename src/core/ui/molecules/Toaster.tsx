import { Toaster as Sonner } from '@core/ui/primitives/sonner';
import { DESKTOP_QUERY, useMediaQuery } from '@core/ui/hooks/useMediaQuery';
import { Icon } from '@core/ui/icons/Icon';

export interface ToasterProps {
  /** Separación inferior en móvil (p. ej. alto de una barra de acción fija). */
  readonly mobileBottomOffset?: number;
}

/**
 * Notificaciones (sonner): se monta una sola vez dentro de la isla raíz de la página.
 * Abajo al centro en móvil, abajo a la derecha en escritorio; tema claro y sobrio.
 */
export function Toaster({ mobileBottomOffset = 16 }: ToasterProps) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  return (
    <Sonner
      position={isDesktop ? 'bottom-right' : 'bottom-center'}
      offset={isDesktop ? 24 : { bottom: mobileBottomOffset }}
      mobileOffset={{ bottom: mobileBottomOffset, left: 16, right: 16 }}
      visibleToasts={3}
      icons={{ success: <Icon name="circle-check" className="text-emerald-600" /> }}
      toastOptions={{
        classNames: {
          toast:
            '!rounded-lg !border !border-zinc-200 !bg-white !font-sans !text-sm !text-zinc-900 !shadow-sm',
          description: '!text-zinc-600',
          actionButton: '!bg-zinc-900 !text-white',
        },
      }}
    />
  );
}
