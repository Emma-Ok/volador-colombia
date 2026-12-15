import type { AsistenciaRegistrada } from '@volador/shared';
import { Badge } from '@core/ui/atoms/Badge';
import { Icon } from '@core/ui/icons/Icon';
import type { AdminAsistenciaTexts } from '@modules/admin/data/admin.asistencia.data';
import { formatFechaHora, formatTemplate } from '@modules/admin/lib/admin';

type Texts = AdminAsistenciaTexts['ficha'];

interface Props {
  readonly asistencia: AsistenciaRegistrada;
  readonly abierta: boolean;
  readonly texts: Texts;
}

/** Una asistencia colapsable: fecha, resultado y, dentro, los datos de ese momento y cada respuesta. */
export function AsistenciaRegistro({ asistencia: a, abierta, texts }: Props) {
  const { nombre, documento, empresa, cargo, correo } = a.datosPrecargados;
  return (
    <details open={abierta} className="group rounded-md border border-line-soft" data-asistencia={a.id}>
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
        <Icon name="chevron-right" className="size-4 text-ink-subtle transition-transform group-open:rotate-90" />
        <span className="font-medium text-ink">{formatFechaHora(a.fecha)}</span>
        <Calificacion asistencia={a} texts={texts} />
        {!a.valida && <Badge variant="warning">{texts.noCuenta}</Badge>}
        <span className="font-mono text-xs text-ink-subtle">
          {formatTemplate(texts.version, { n: a.version })}
          {a.ciclo > 1 && ` · ${formatTemplate(texts.ciclo, { n: a.ciclo - 1 })}`}
        </span>
      </summary>
      <div className="flex flex-col gap-3 border-t border-line-soft p-3 text-sm">
        <p className="break-words text-ink">
          <span className="text-xs text-ink-subtle">{texts.datos}: </span>
          {[nombre, documento, empresa, cargo, correo].filter(Boolean).join(' · ')}
        </p>
        {a.alertas.length > 0 && (
          <div className="rounded-lg border border-warning-line bg-warning-soft p-3 text-warning" data-alertas>
            <p className="font-medium">{texts.alertas}</p>
            <ul className="list-disc pl-5">
              {a.alertas.map((alerta) => (
                <li key={alerta}>{alerta}</li>
              ))}
            </ul>
          </div>
        )}
        <dl className="flex flex-col gap-2">
          {a.respuestas.map((r) => (
            <div key={r.campoId}>
              <dt className="text-xs text-pretty text-ink-subtle">{r.etiqueta}</dt>
              <dd className="break-words text-ink">{r.valor || texts.sinRespuesta}</dd>
            </div>
          ))}
        </dl>
      </div>
    </details>
  );
}

function Calificacion({ asistencia: a, texts }: Omit<Props, 'abierta'>) {
  if (!a.calificacion) return null;
  const { puntaje, aprobado } = a.calificacion;
  return (
    <>
      <span className="text-ink-secondary">{formatTemplate(texts.intento, { n: a.intento })}</span>
      <span className="font-mono text-ink tabular-nums">{formatTemplate(texts.puntaje, { puntaje })}</span>
      <Badge variant={aprobado ? 'success' : 'danger'}>{aprobado ? `✓ ${texts.aprobado}` : `✗ ${texts.reprobado}`}</Badge>
    </>
  );
}
