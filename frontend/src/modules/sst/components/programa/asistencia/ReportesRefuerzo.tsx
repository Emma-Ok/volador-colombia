import { useId, useState } from 'react';
import { API_REPORTES } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { cardSurface } from '@core/ui/tokens';
import { asistenciaContent } from '@modules/sst/data/asistencia.data';
import { useCanalReportes } from '@modules/sst/services/useCanalReportes';

const texts = asistenciaContent.reportes;

/**
 * QR y enlace del canal de reportes (0029), debajo de un formulario con `mostrarReportes`. El enlace abre otra
 * pestaña para no perder lo que se está respondiendo; sin señal, el QR se oculta y queda el enlace.
 */
export function ReportesRefuerzo() {
  const id = useId();
  const { href } = useCanalReportes();
  const [sinQr, setSinQr] = useState(false);
  return (
    <section
      aria-labelledby={id}
      className={cn(cardSurface, 'flex flex-col items-center gap-4 p-4 sm:flex-row sm:items-start sm:p-6')}
      data-reportes-refuerzo
    >
      {!sinQr && (
        <img
          src={API_REPORTES.qr}
          alt={texts.qrAlt}
          width={160}
          height={160}
          loading="lazy"
          decoding="async"
          onError={() => setSinQr(true)}
          className="size-40 shrink-0"
        />
      )}
      <div className="flex min-w-0 flex-col items-start gap-3">
        <h3 id={id} className="text-body font-semibold text-balance text-ink">
          {texts.titulo}
        </h3>
        <p className="text-label text-pretty text-ink-secondary">{texts.texto}</p>
        <Button href={href} external variant="outline" icon="arrow-up-right" iconPosition="end">
          {texts.enlace}
        </Button>
      </div>
    </section>
  );
}
