import { Toaster as Sonner } from '@core/ui/primitives/sonner';
import { DESKTOP_QUERY, useMediaQuery } from '@core/ui/hooks/useMediaQuery';
import { Icon } from '@core/ui/icons/Icon';
import { conLimiteDeError } from '@core/ui/LimiteDeError';

export interface ToasterProps {
  /** Separación inferior en móvil (p. ej. alto de una barra de acción fija). */
  readonly mobileBottomOffset?: number;
}

/**
 * Notificaciones (sonner): se monta una sola vez por página. Recorrido: dentro de la isla raíz (`ProgramaShell`).
 * Panel: isla propia en `AdminShell`, que recibe los avisos de las demás islas.
 * Abajo al centro en móvil, abajo a la derecha en escritorio; tema claro y sobrio.
 */
function ToasterIsla({ mobileBottomOffset = 16 }: ToasterProps) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  return (
    <Sonner
      position={isDesktop ? 'bottom-right' : 'bottom-center'}
      offset={isDesktop ? 24 : { bottom: mobileBottomOffset }}
      mobileOffset={{ bottom: mobileBottomOffset, left: 16, right: 16 }}
      visibleToasts={3}
      icons={{
        success: <Icon name="circle-check" className="text-success-graphic" />,
        error: <Icon name="alert" className="text-danger" />,
      }}
      toastOptions={{
        classNames: {
          // Superficie blanca, borde `line`, sombra `raised` (flota sobre el contenido) y texto 14px en `ink`.
          toast: '!min-h-11 !rounded-lg !border !border-line !bg-surface !font-sans !text-label !text-ink !shadow-raised',
          title: '!font-medium',
          description: '!text-ink-secondary',
          error: '!border-danger-line',
          actionButton: '!min-h-9 !rounded-md !bg-ink !font-medium !text-white',
        },
      }}
    />
  );
}

export const Toaster = conLimiteDeError(ToasterIsla, 'Toaster');
