import type { MiReporte } from '@volador/shared';
import { TEXTO_ESTADO_REPORTE, type EstadoReporte } from '@volador/shared/reportes-reglas';
import { cn } from '@core/lib/cn';
import { Badge, type BadgeVariant } from '@core/ui/atoms/Badge';
import { EstadoCarga } from '@core/ui/molecules/EstadoCarga';
import { cardSurface } from '@core/ui/tokens';
import type { ReporteNuevoTexts } from '@modules/sst/data/reporteNuevo.data';
import { fechaCorta } from '@modules/sst/lib/programa';

export interface MisReportesProps {
  /** `null`: no se pudieron cargar. */
  readonly reportes: readonly MiReporte[] | null;
  readonly texts: ReporteNuevoTexts['mios'];
  /** Con él, si no se pudieron cargar, aparece "Reintentar". */
  readonly onReintentar?: (() => void) | undefined;
}

const VARIANTE: Readonly<Record<EstadoReporte, BadgeVariant>> = {
  abierto: 'warning',
  en_gestion: 'warning',
  cerrado: 'success',
  descartado: 'default',
};

/** Lo que la persona ha reportado, con su estado y, al cerrarse, qué se hizo. */
export function MisReportes({ reportes, texts, onReintentar }: MisReportesProps) {
  return (
    <section aria-labelledby="mis-reportes-titulo" className="flex flex-col gap-3" data-mis-reportes>
      <h2 id="mis-reportes-titulo" className="text-heading font-semibold text-ink">
        {texts.titulo}
      </h2>
      <Contenido reportes={reportes} texts={texts} onReintentar={onReintentar} />
    </section>
  );
}

function Contenido({ reportes, texts, onReintentar }: MisReportesProps) {
  if (reportes === null) return <EstadoCarga estado="error" mensajeError={texts.error} onReintentar={onReintentar} />;
  if (reportes.length === 0) return <p className="text-label text-ink-secondary">{texts.vacio}</p>;
  return (
    <ul className={cn(cardSurface, 'divide-y divide-line-soft')}>
      {reportes.map((r) => (
        <li key={r.id} className="flex flex-col gap-1.5 p-4" data-mi-reporte={r.consecutivo}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-mono text-label font-medium text-ink">{r.consecutivo}</span>
            <Badge variant={VARIANTE[r.estado]}>{TEXTO_ESTADO_REPORTE[r.estado]}</Badge>
            <span className="ml-auto font-mono text-xs text-ink-subtle tabular-nums">{fechaCorta(r.creadoEn)}</span>
          </div>
          <p className="text-label text-ink">
            {texts.tipos[r.tipo]} · {r.categoria}
          </p>
          <p className="text-label break-words text-ink-secondary">{r.lugar}</p>
          {r.accionCorrectiva && (
            <p className="mt-1 text-label break-words whitespace-pre-line text-ink-secondary">
              <span className="font-medium text-ink">{texts.accion}: </span>
              {r.accionCorrectiva}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
