import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { cardSurface } from '@core/ui/tokens';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { EstadoCarga } from '@core/ui/molecules/EstadoCarga';
import type { RespuestasEvaluacionTexts } from '@modules/admin/domain/types/respuestas';
import { agruparPorModulo } from '@modules/admin/lib/respuestas';
import { useRespuestasEvaluacion, type EstadoRespuestas } from '@modules/admin/services/useRespuestasEvaluacion';
import { IntentoRespondido } from './IntentoRespondido';

export interface RespuestasEvaluacionProps {
  readonly personaId: string;
  readonly texts: RespuestasEvaluacionTexts;
}

function Contenido({ estado, texts }: { readonly estado: EstadoRespuestas; readonly texts: RespuestasEvaluacionTexts }) {
  if (estado.tipo === 'error') return <EstadoCarga className="mt-3" estado="error" mensajeError={estado.mensaje} />;
  if (estado.tipo === 'cargando') return <EstadoCarga className="mt-3" estado="cargando" carga="tarjeta" etiquetaCarga={texts.cargando} />;
  if (estado.tipo !== 'listo') return null;
  const modulos = agruparPorModulo(estado.datos.intentos);
  if (modulos.length === 0) return <p className="mt-3 text-sm text-ink-secondary">{texts.vacio}</p>;
  return (
    <div className="mt-3 flex flex-col gap-4">
      {modulos.map((m) => (
        <section key={m.moduloId} aria-label={m.moduloTitulo} className="flex flex-col gap-2" data-modulo={m.moduloId}>
          <h3 className="text-sm font-semibold text-pretty text-ink">{m.moduloTitulo}</h3>
          {m.intentos.map((i, n) => (
            <IntentoRespondido key={i.intentoId} intento={i} abierto={n === 0} texts={texts} />
          ))}
        </section>
      ))}
    </div>
  );
}

/**
 * Respuestas de las evaluaciones (solo rol sst; la página no la monta para consulta y el backend responde 403).
 * No se cargan con la ficha: cada consulta queda en la auditoría, así que se piden con "Ver respuestas".
 */
function RespuestasEvaluacionIsla({ personaId, texts }: RespuestasEvaluacionProps) {
  const { estado, cargar } = useRespuestasEvaluacion(personaId, texts.networkError);
  const mostrarBoton = estado.tipo !== 'listo';
  return (
    <section aria-labelledby="respuestas-titulo" className={cn(cardSurface, 'p-4 sm:p-5')} data-admin-respuestas>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="respuestas-titulo" className="text-sm font-semibold text-ink">
            {texts.title}
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">{texts.intro}</p>
        </div>
        {mostrarBoton && (
          <Button variant="outline" size="sm" icon="eye" cargando={estado.tipo === 'cargando'} onClick={() => void cargar()}>
            {estado.tipo === 'cargando' ? texts.cargando : texts.ver}
          </Button>
        )}
      </div>
      <div aria-live="polite">
        <Contenido estado={estado} texts={texts} />
      </div>
    </section>
  );
}

export const RespuestasEvaluacion = conLimiteDeError(RespuestasEvaluacionIsla, 'RespuestasEvaluacion');
