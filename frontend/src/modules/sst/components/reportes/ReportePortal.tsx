import { useState } from 'react';
import type { FormularioReporte, MiReporte } from '@volador/shared';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { cardSurface } from '@core/ui/tokens';
import { cn } from '@core/lib/cn';
import type { ReporteNuevoTexts } from '@modules/sst/data/reporteNuevo.data';
import { MisReportes } from '@modules/sst/components/reportes/MisReportes';
import { ReporteForm } from '@modules/sst/components/reportes/ReporteForm';
import { misReportes } from '@modules/sst/services/reportesApi';
import { useReporteNuevo } from '@modules/sst/services/useReporteNuevo';

export interface ReportePortalProps {
  /** Dueño del borrador (en un celular compartido, cada quien el suyo). */
  readonly personaId: string;
  readonly formulario: FormularioReporte;
  /** `null`: no se pudieron cargar. */
  readonly reportes: readonly MiReporte[] | null;
  readonly texts: ReporteNuevoTexts;
}

/** Formulario para reportar un acto o una condición insegura y, debajo, los reportes que ya hizo la persona. */
function ReportePortalIsla({ personaId, formulario, reportes: iniciales, texts }: ReportePortalProps) {
  const [reportes, setReportes] = useState(iniciales);
  const refrescar = async () => {
    const result = await misReportes();
    if (result.ok) setReportes(result.data.reportes);
  };
  const control = useReporteNuevo({ personaId, formulario, texts, onRegistrado: () => void refrescar() });
  return (
    <div className="flex flex-col gap-8">
      {formulario.categorias.length > 0 ? (
        <ReporteForm control={control} formulario={formulario} texts={texts} />
      ) : (
        <p className={cn(cardSurface, 'p-4 text-body text-ink-secondary md:p-6')}>{texts.form.sinCategorias}</p>
      )}
      <MisReportes reportes={reportes} texts={texts.mios} onReintentar={() => void refrescar()} />
    </div>
  );
}

export const ReportePortal = conLimiteDeError(ReportePortalIsla, 'ReportePortal');
