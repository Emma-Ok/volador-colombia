import type { AvisoTrabajador, BandejaAvisos } from '@volador/shared';
import type { Audiencia } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Badge } from '@core/ui/atoms/Badge';
import { BotonConCarga } from '@core/ui/atoms/BotonConCarga';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { cardSurface } from '@core/ui/tokens';
import type { AvisosTexts } from '@modules/sst/data/avisos.data';
import { VARIANTE_AVISO } from '@modules/sst/lib/avisos';
import { fechaCorta } from '@modules/sst/lib/programa';
import { RECORRIDOS } from '@modules/sst/lib/recorrido';
import { useBandejaAvisos } from '@modules/sst/services/useAvisos';

export interface AvisosBandejaProps {
  readonly bandeja: BandejaAvisos;
  readonly audiencia: Audiencia;
  readonly texts: AvisosTexts;
}

/** Bandeja de la persona (isla): los avisos llegan con la página; leer responde con la bandeja actualizada. */
function AvisosBandejaIsla({ bandeja, audiencia, texts }: AvisosBandejaProps) {
  const { items, noLeidos, ocupado, error, marcar, leerTodos, abrir } = useBandejaAvisos(bandeja, RECORRIDOS[audiencia].api);
  if (items.length === 0) {
    return <p className={cn(cardSurface, 'px-4 py-8 text-center text-label text-ink-secondary')}>{texts.vacio}</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      {noLeidos > 1 && (
        <BotonConCarga variant="outline" size="sm" icon="check" className="self-end" disabled={ocupado} onClick={leerTodos}>
          {texts.leerTodos}
        </BotonConCarga>
      )}
      {error && (
        <p role="alert" className="text-label text-danger">
          {texts.error}
        </p>
      )}
      <ul className={cn(cardSurface, 'divide-y divide-line-soft')}>
        {items.map((a) => (
          <Aviso key={a.id} aviso={a} ocupado={ocupado} texts={texts} onMarcar={() => marcar(a)} onAbrir={() => abrir(a)} />
        ))}
      </ul>
    </div>
  );
}

interface AvisoProps {
  readonly aviso: AvisoTrabajador;
  readonly ocupado: boolean;
  readonly texts: AvisosTexts;
  readonly onMarcar: () => Promise<unknown>;
  readonly onAbrir: () => Promise<unknown>;
}

function Aviso({ aviso, ocupado, texts, onMarcar, onAbrir }: AvisoProps) {
  const sinLeer = aviso.leidoEn === null;
  return (
    <li className={cn('flex flex-col gap-2 p-4', sinLeer && 'bg-surface-subtle')} data-aviso={aviso.evento}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-label font-semibold text-ink">{aviso.titulo}</h2>
        {sinLeer && <Badge variant={VARIANTE_AVISO[aviso.evento]}>{texts.nuevo}</Badge>}
        <span className="ml-auto font-mono text-xs text-ink-subtle tabular-nums">{fechaCorta(aviso.creadoEn)}</span>
      </div>
      <p className="text-label text-pretty break-words text-ink-secondary">{aviso.mensaje}</p>
      <div className="flex flex-wrap gap-2">
        {aviso.enlace && (
          <BotonConCarga variant="outline" size="sm" icon="arrow-right" iconPosition="end" disabled={ocupado} onClick={onAbrir}>
            {texts.abrir}
          </BotonConCarga>
        )}
        {sinLeer && (
          <BotonConCarga variant="ghost" size="sm" disabled={ocupado} onClick={onMarcar}>
            {texts.marcarLeido}
          </BotonConCarga>
        )}
      </div>
    </li>
  );
}

export const AvisosBandeja = conLimiteDeError(AvisosBandejaIsla, 'AvisosBandeja');
