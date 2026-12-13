import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@core/ui/primitives/dialog';
import { plazoContent as textos } from '@modules/sst/data/plazo.data';
import { textoBanner } from '@modules/sst/lib/plazo';
import { useRecorrido } from '@modules/sst/lib/recorrido';
import { usePlazoRecorrido } from '@modules/sst/services/usePlazoRecorrido';

/**
 * Plazo de la capacitación (0033): banner fijo arriba si está por vencer o vencido, y una ventana la primera vez que
 * entra ese día. Nunca bloquea: "Continuar capacitación" lleva a la siguiente actividad pendiente.
 */
export function PlazoEnRecorrido() {
  const { api, rutas } = useRecorrido();
  const { plazo, recordatorio, cerrarRecordatorio } = usePlazoRecorrido(api);
  if (!plazo) return null;
  const vencido = plazo.estado === 'vencido';
  const mensaje = textoBanner(plazo, textos);
  return (
    <>
      <div
        role="status"
        data-plazo={plazo.estado}
        className={cn(
          'sticky top-0 z-10 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm font-semibold',
          vencido ? 'border-danger-line bg-danger-soft text-danger' : 'border-warning-line bg-warning-soft text-warning',
        )}
      >
        <Icon name={vencido ? 'alert' : 'clock'} className="mt-0.5 size-4 shrink-0" />
        <p className="min-w-0 flex-1 text-pretty">{mensaje}</p>
      </div>
      <Dialog open={recordatorio} onOpenChange={(abierto) => !abierto && cerrarRecordatorio()}>
        <DialogContent className="rounded-xl bg-surface sm:max-w-md" data-plazo-recordatorio>
          <DialogHeader className="text-left">
            <DialogTitle className="text-ink">{vencido ? textos.modal.titleVencido : textos.modal.titlePorVencer}</DialogTitle>
            <DialogDescription className="text-ink-secondary">
              {mensaje}. {textos.modal.nota}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button href={rutas.inicio} icon="arrow-right" onClick={cerrarRecordatorio}>
              {textos.modal.continuar}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
