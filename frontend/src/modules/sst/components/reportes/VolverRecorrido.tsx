import { API_SST } from '@volador/shared/reglas';
import { useCuenta } from '@core/navigation/useCuenta';
import { Icon } from '@core/ui/icons/Icon';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { cn } from '@core/lib/cn';
import { focusRing } from '@core/ui/tokens';
import { volverAlRecorrido } from '@modules/sst/lib/reportes';

/**
 * "Volver" de la página de reportes (estática y común a las dos audiencias): el HTML trae el recorrido del
 * trabajador y, si `/cuenta` dice que la sesión es de contratista, cambia al suyo.
 */
function VolverRecorridoIsla() {
  const { href, label } = volverAlRecorrido(useCuenta(API_SST.cuenta)?.trabajador?.audiencia);
  return (
    <a
      href={href}
      className={cn(
        '-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-ink-secondary hover:text-ink',
        focusRing,
      )}
    >
      <Icon name="arrow-left" />
      {label}
    </a>
  );
}

export const VolverRecorrido = conLimiteDeError(VolverRecorridoIsla, 'VolverRecorrido');
