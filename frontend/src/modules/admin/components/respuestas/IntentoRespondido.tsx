import type { IntentoEvaluacionDetalle } from '@volador/shared';
import { Badge } from '@core/ui/atoms/Badge';
import { Icon } from '@core/ui/icons/Icon';
import type { RespuestasEvaluacionTexts } from '@modules/admin/domain/types/respuestas';
import { formatFechaHora, formatTemplate } from '@modules/admin/lib/admin';
import { PreguntaRespondida } from './PreguntaRespondida';

interface Props {
  readonly intento: IntentoEvaluacionDetalle;
  readonly abierto: boolean;
  readonly texts: RespuestasEvaluacionTexts;
}

/** Un intento colapsable (`<details>`): encabezado con número, fecha, puntaje y resultado. */
export function IntentoRespondido({ intento: i, abierto, texts }: Props) {
  return (
    <details open={abierto} className="group rounded-md border border-line-soft" data-intento={i.intentoId}>
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
        <Icon name="chevron-right" className="size-4 text-ink-subtle transition-transform group-open:rotate-90" />
        <span className="font-medium text-ink">{formatTemplate(texts.intento, { n: i.numeroIntento })}</span>
        <span className="text-ink-secondary">{formatFechaHora(i.fecha)}</span>
        <span className="font-mono text-ink tabular-nums">
          {i.paraRevisar
            ? formatTemplate(texts.puntajeConRevision, { puntaje: i.puntaje, total: i.total, n: i.paraRevisar })
            : formatTemplate(texts.puntaje, { puntaje: i.puntaje, total: i.total })}
        </span>
        <Badge variant={i.aprobado ? 'success' : 'danger'}>{i.aprobado ? `✓ ${texts.aprobado}` : `✗ ${texts.reprobado}`}</Badge>
        {i.archivado && <Badge variant="default">{texts.archivado}</Badge>}
        <span className="font-mono text-xs text-ink-subtle">{formatTemplate(texts.version, { n: i.versionEvaluacion })}</span>
      </summary>
      <div className="px-3 pb-2">
        {i.conDetalle ? (
          <ol className="flex flex-col">
            {i.respuestas.map((r) => (
              <PreguntaRespondida key={r.preguntaId} respuesta={r} texts={texts} />
            ))}
          </ol>
        ) : (
          <p className="border-t border-line-soft py-3 text-sm text-ink-secondary">{texts.sinDetalle}</p>
        )}
      </div>
    </details>
  );
}
