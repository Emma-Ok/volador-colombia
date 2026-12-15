import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { cardSurface, fieldError } from '@core/ui/tokens';
import type { AdminAsistenciaTexts } from '@modules/admin/data/admin.asistencia.data';
import { asistenciasPorModulo } from '@modules/admin/lib/asistencia';
import { useAsistenciasPersona, type EstadoAsistencias } from '@modules/admin/services/useAsistenciasPersona';
import { AsistenciaRegistro } from './AsistenciaRegistro';

type Texts = AdminAsistenciaTexts['ficha'];

export interface AsistenciasPersonaProps {
  readonly personaId: string;
  readonly texts: Texts;
}

function Contenido({ estado, texts }: { readonly estado: EstadoAsistencias; readonly texts: Texts }) {
  if (estado.tipo === 'error') {
    return (
      <p role="alert" className={cn(fieldError, 'mt-2')}>
        {estado.mensaje}
      </p>
    );
  }
  if (estado.tipo !== 'listo') return null;
  const modulos = asistenciasPorModulo(estado.datos.asistencias);
  if (modulos.length === 0) return <p className="mt-3 text-sm text-ink-secondary">{texts.vacio}</p>;
  return (
    <div className="mt-3 flex flex-col gap-4">
      {modulos.map((m) => (
        <section key={m.moduloId} aria-label={m.moduloTitulo} className="flex flex-col gap-2" data-modulo={m.moduloId}>
          <h3 className="text-sm font-semibold text-pretty text-ink">{m.moduloTitulo}</h3>
          {m.asistencias.map((a, n) => (
            <AsistenciaRegistro key={a.id} asistencia={a} abierta={n === 0} texts={texts} />
          ))}
        </section>
      ))}
    </div>
  );
}

/** Asistencias con formulario de la ficha (solo rol sst: la página no la monta para consulta y el backend da 403). */
function AsistenciasPersonaIsla({ personaId, texts }: AsistenciasPersonaProps) {
  const { estado, cargar } = useAsistenciasPersona(personaId, texts.error);
  return (
    <section aria-labelledby="asistencias-titulo" className={cn(cardSurface, 'p-4 sm:p-5')} data-admin-asistencias>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="asistencias-titulo" className="text-sm font-semibold text-ink">
            {texts.title}
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">{texts.intro}</p>
        </div>
        {estado.tipo !== 'listo' && (
          <Button variant="outline" size="sm" icon="eye" disabled={estado.tipo === 'cargando'} onClick={() => void cargar()}>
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

export const AsistenciasPersona = conLimiteDeError(AsistenciasPersonaIsla, 'AsistenciasPersona');
