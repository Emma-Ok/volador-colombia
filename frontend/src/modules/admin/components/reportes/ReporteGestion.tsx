import type { ReactNode } from 'react';
import type { ReporteDetalle } from '@volador/shared';
import type { RolAdmin } from '@volador/shared/reglas';
import { TEXTO_ESTADO_REPORTE } from '@volador/shared/reportes-reglas';
import { cn } from '@core/lib/cn';
import { Badge } from '@core/ui/atoms/Badge';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { cardSurface, focusRing } from '@core/ui/tokens';
import type { AdminReportesTexts } from '@modules/admin/data/admin.reportes.data';
import { formatFecha, formatFechaHora } from '@modules/admin/lib/admin';
import { VARIANTE_ESTADO_REPORTE, lineasDeEvento } from '@modules/admin/lib/reportes';
import { useReporteGestion } from '@modules/admin/services/useReporteGestion';
import { FormGestion } from './FormGestion';
import { FotoReporte } from './FotoReporte';

export interface ReporteGestionProps {
  readonly reporte: ReporteDetalle;
  /** Solo `sst` cambia el reporte (el servidor responde 403 al rol consulta). */
  readonly rol: RolAdmin;
  readonly texts: AdminReportesTexts;
}

interface ParteProps {
  readonly reporte: ReporteDetalle;
  readonly texts: AdminReportesTexts;
}

/** Detalle del reporte (isla): lo que se reportó, la gestión del responsable SST y el historial, siempre al día. */
function ReporteGestionIsla({ reporte: inicial, rol, texts }: ReporteGestionProps) {
  const control = useReporteGestion(inicial, texts);
  const { reporte } = control;
  return (
    <>
      <header className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-mono text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{reporte.consecutivo}</h1>
          <Badge variant={VARIANTE_ESTADO_REPORTE[reporte.estado]}>{TEXTO_ESTADO_REPORTE[reporte.estado]}</Badge>
          {reporte.vencido && <Badge variant="danger">{texts.vencido}</Badge>}
        </div>
        <p className="text-body text-ink-secondary">{texts.tipos[reporte.tipo]}</p>
      </header>
      <DatosReporte reporte={reporte} texts={texts} />
      {rol === 'sst' ? <FormGestion control={control} texts={texts} /> : <GestionSoloLectura reporte={reporte} texts={texts} />}
      <Historial reporte={reporte} texts={texts} />
    </>
  );
}

function Dato({ etiqueta, children }: { readonly etiqueta: string; readonly children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs font-medium text-ink-secondary">{etiqueta}</dt>
      <dd className="text-label break-words whitespace-pre-line text-ink">{children}</dd>
    </div>
  );
}

function DatosReporte({ reporte: r, texts }: ParteProps) {
  const t = texts.detalle;
  return (
    <section aria-labelledby="reporte-datos" className={cn(cardSurface, 'flex flex-col gap-4 p-4 sm:p-6')}>
      <h2 id="reporte-datos" className="text-heading font-semibold text-ink">
        {t.datos}
      </h2>
      <dl className="grid gap-4 sm:grid-cols-2">
        <Dato etiqueta={t.categoria}>{r.categoria}</Dato>
        <Dato etiqueta={t.fecha}>{formatFechaHora(r.creadoEn)}</Dato>
        <Dato etiqueta={t.lugar}>{r.lugar}</Dato>
        <Dato etiqueta={t.sede}>{r.sede ?? texts.sinSede}</Dato>
        <Dato etiqueta={t.persona}>
          <a href={r.persona.enlace} className={cn('rounded-md font-medium underline-offset-2 hover:underline', focusRing)}>
            {r.persona.nombre}
          </a>
          {r.persona.cargo ? ` · ${r.persona.cargo}` : ''}
        </Dato>
        <div className="sm:col-span-2">
          <Dato etiqueta={t.descripcion}>{r.descripcion}</Dato>
        </div>
      </dl>
      <FotoReporte id={r.id} consecutivo={r.consecutivo} tieneFoto={r.tieneFoto} texts={t} />
    </section>
  );
}

/** Rol consulta: los datos de la gestión, sin ningún control. */
function GestionSoloLectura({ reporte: r, texts }: ParteProps) {
  const t = texts.detalle;
  return (
    <section aria-labelledby="reporte-gestion" className={cn(cardSurface, 'flex flex-col gap-4 p-4 sm:p-6')} data-solo-lectura>
      <h2 id="reporte-gestion" className="text-heading font-semibold text-ink">
        {t.gestion}
      </h2>
      <p className="text-label text-ink-secondary">{t.soloLectura}</p>
      <dl className="grid gap-4 sm:grid-cols-2">
        <Dato etiqueta={t.responsable}>{r.responsable ? (r.responsable.nombre ?? r.responsable.email) : texts.sinResponsable}</Dato>
        <Dato etiqueta={t.compromiso}>{r.fechaCompromiso ? formatFecha(r.fechaCompromiso) : t.sinDato}</Dato>
        <div className="sm:col-span-2">
          <Dato etiqueta={t.accion}>{r.accionCorrectiva ?? t.sinDato}</Dato>
        </div>
      </dl>
    </section>
  );
}

function Historial({ reporte, texts }: ParteProps) {
  return (
    <section aria-labelledby="reporte-historial" className={cn(cardSurface, 'flex flex-col gap-4 p-4 sm:p-6')}>
      <h2 id="reporte-historial" className="text-heading font-semibold text-ink">
        {texts.detalle.historial}
      </h2>
      <ol className="flex flex-col divide-y divide-line-soft" data-historial>
        {reporte.historial.map((e) => (
          <li key={e.id} className="flex flex-col gap-0.5 py-3 first:pt-0 last:pb-0">
            {lineasDeEvento(e, reporte.persona.nombre, texts).map((linea) => (
              <p key={linea} className="text-label font-medium break-words text-ink">
                {linea}
              </p>
            ))}
            {e.comentario && <p className="text-label break-words whitespace-pre-line text-ink-secondary">{e.comentario}</p>}
            <p className="text-xs text-ink-subtle">
              {e.admin ? `${e.admin.nombre ?? e.admin.email} · ` : ''}
              <span className="font-mono tabular-nums">{formatFechaHora(e.fecha)}</span>
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export const ReporteGestion = conLimiteDeError(ReporteGestionIsla, 'ReporteGestion');
