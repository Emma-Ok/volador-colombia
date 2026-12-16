import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { containerClass } from '@core/ui/layout/container';
import { SectionHeader } from '@core/ui/molecules/SectionHeader';
import type { AvisoAudiencia } from '@modules/sst/lib/capacitacion';
import { useCambiarCuenta } from '@modules/sst/services/useCambiarCuenta';

export interface AvisoOtraAudienciaProps {
  readonly aviso: AvisoAudiencia;
  /** Confirmación al salir con envíos sin conexión en espera (`{n}`: cuántos). */
  readonly textoPendientes: string;
}

interface VistaProps {
  readonly aviso: AvisoAudiencia;
  readonly saliendo: boolean;
  readonly error: string | null;
  readonly onCambiarCuenta: () => void;
}

/** Presentación pura: por qué no se abre la sección y las dos salidas (volver a lo propio o cambiar de cuenta). */
export function AvisoOtraAudienciaView({ aviso, saliendo, error, onCambiarCuenta }: VistaProps) {
  return (
    <section
      aria-labelledby="aviso-audiencia"
      data-aviso-audiencia
      className={cn(containerClass, 'flex max-w-xl flex-col gap-6 py-12 sm:py-16')}
    >
      <SectionHeader id="aviso-audiencia" as="h1" size="page" icon="lock" title={aviso.title} description={aviso.message} />
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <Button href={aviso.volverHref} icon="arrow-left">
          {aviso.volver}
        </Button>
        <Button variant="outline" icon="log-out" onClick={onCambiarCuenta} cargando={saliendo}>
          {saliendo ? aviso.saliendo : aviso.cambiarCuenta}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </section>
  );
}

/** Aviso de una sección de la otra audiencia (el backend ya respondió 403 `audiencia_no_permitida`). */
function AvisoOtraAudienciaIsla({ aviso, textoPendientes }: AvisoOtraAudienciaProps) {
  const { saliendo, error, cambiarCuenta } = useCambiarCuenta(aviso.ingresarHref, textoPendientes);
  return <AvisoOtraAudienciaView aviso={aviso} saliendo={saliendo} error={error} onCambiarCuenta={() => void cambiarCuenta()} />;
}

export const AvisoOtraAudiencia = conLimiteDeError(AvisoOtraAudienciaIsla, 'AvisoOtraAudiencia');
