import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { focusRing } from '@core/ui/tokens';
import { avisosContent as textos } from '@modules/sst/data/avisos.data';
import { useRecorrido } from '@modules/sst/lib/recorrido';
import { useAvisosEnRecorrido } from '@modules/sst/services/useAvisos';
import { formatTemplate } from '@modules/sst/services/progress';

/** Sobre la actividad: cuántos avisos faltan por leer, o solo el enlace a la bandeja; sin avisos no muestra nada. */
export function AvisosEnRecorrido() {
  const { api, rutas } = useRecorrido();
  const bandeja = useAvisosEnRecorrido(api);
  if (!bandeja || bandeja.items.length === 0) return null;
  const { noLeidos } = bandeja;
  if (noLeidos === 0) {
    return (
      <a
        href={rutas.avisos}
        data-mis-avisos
        className={cn(
          'inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg text-sm font-medium text-ink-secondary hover:text-ink',
          focusRing,
        )}
      >
        <Icon name="bell" className="size-4" />
        {textos.title}
      </a>
    );
  }
  return (
    <div
      role="status"
      data-avisos-sin-leer={noLeidos}
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-warning-line bg-warning-soft px-3 py-2 text-sm text-warning"
    >
      <Icon name="bell" className="size-4 shrink-0" />
      <p className="min-w-0 flex-1 font-semibold">
        {noLeidos === 1 ? textos.sinLeerUno : formatTemplate(textos.sinLeerVarios, { n: noLeidos })}
      </p>
      <Button size="sm" variant="outline" href={rutas.avisos}>
        {textos.ver}
      </Button>
    </div>
  );
}
