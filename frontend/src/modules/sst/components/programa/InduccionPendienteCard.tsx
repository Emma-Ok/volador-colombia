import { Button } from '@core/ui/atoms/Button';
import { cn } from '@core/lib/cn';
import { cardSurface } from '@core/ui/tokens';
import { capacitacionContent } from '@modules/sst/data/capacitacion.data';

const t = {
  titulo: 'Inducción de trabajadores y contratistas',
  mensaje: 'Tienes pendiente la inducción de la empresa. Hazla a tu ritmo desde el celular.',
  accion: 'Ir a la inducción',
} as const;

/** Tarjeta en el inicio de trabajadores y contratistas: solo si la inducción está publicada y la persona no la completó. */
export function InduccionPendienteCard() {
  return (
    <section aria-label={t.titulo} className={cn(cardSurface, 'flex flex-col gap-2 p-4')} data-induccion-pendiente>
      <h2 className="text-sm font-semibold text-ink">{t.titulo}</h2>
      <p className="text-sm text-ink-secondary">{t.mensaje}</p>
      <Button href={capacitacionContent.routes.induccion.inicio} size="sm" className="self-start">
        {t.accion}
      </Button>
    </section>
  );
}
