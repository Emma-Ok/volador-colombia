import type { ReactNode } from 'react';
import type { ReporteDetalle } from '@volador/shared';
import { LIMITES_REPORTE, TEXTO_ESTADO_REPORTE, esEstadoReporte } from '@volador/shared/reportes-reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { cardSurface, fieldControl, fieldError, fieldHint, fieldLabel } from '@core/ui/tokens';
import type { AdminReportesTexts } from '@modules/admin/data/admin.reportes.data';
import { formatTemplate } from '@modules/admin/lib/admin';
import type { ControlGestion } from '@modules/admin/services/useReporteGestion';

export interface FormGestionProps {
  readonly control: ControlGestion;
  readonly texts: AdminReportesTexts;
}

function Campo({ id, label, hint, children }: Readonly<{ id: string; label: string; hint?: string; children: ReactNode }>) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={fieldLabel}>
        {label}
      </label>
      {hint && (
        <p id={`${id}-ayuda`} className={fieldHint}>
          {hint}
        </p>
      )}
      {children}
    </div>
  );
}

const nombreDe = (r: { readonly nombre: string | null; readonly email: string }) => r.nombre ?? r.email;

/** Responsables posibles; si el actual ya no está activo, se conserva en la lista para no perderlo al guardar. */
function opcionesResponsable({ responsables, responsable }: ReporteDetalle) {
  if (!responsable || responsables.some((r) => r.id === responsable.id)) return responsables;
  return [responsable, ...responsables];
}

/** Gestión del responsable SST: estado, responsable, fecha de compromiso, acción correctiva y comentario interno. */
export function FormGestion({ control, texts }: FormGestionProps) {
  const { borrador, guardando, cambiar } = control;
  const t = texts.detalle;
  const area = cn(fieldControl, 'py-2');
  return (
    <section aria-labelledby="reporte-gestion" className={cn(cardSurface, 'p-4 sm:p-6')}>
      <h2 id="reporte-gestion" className="text-heading font-semibold text-ink">
        {t.gestion}
      </h2>
      <form
        noValidate
        aria-busy={guardando}
        data-form-gestion
        onSubmit={(e) => {
          e.preventDefault();
          void control.guardar();
        }}
        className="mt-4 flex flex-col gap-5"
      >
        <CamposSeguimiento control={control} texts={texts} />
        <Campo id="gestion-accion" label={t.accion} hint={t.accionHint}>
          <textarea
            id="gestion-accion"
            rows={3}
            maxLength={LIMITES_REPORTE.accionCorrectiva}
            value={borrador.accionCorrectiva}
            aria-describedby="gestion-accion-ayuda"
            onChange={(e) => cambiar({ accionCorrectiva: e.target.value })}
            className={area}
          />
        </Campo>
        <Campo id="gestion-comentario" label={t.comentario} hint={t.comentarioHint}>
          <textarea
            id="gestion-comentario"
            rows={2}
            maxLength={LIMITES_REPORTE.comentario}
            value={borrador.comentario}
            aria-describedby="gestion-comentario-ayuda"
            onChange={(e) => cambiar({ comentario: e.target.value })}
            className={area}
          />
        </Campo>
        <PieGestion control={control} texts={t} />
      </form>
    </section>
  );
}

/** Estado (solo los permitidos desde el actual), responsable y fecha de compromiso. */
function CamposSeguimiento({ control: { reporte, borrador, cambiar }, texts }: FormGestionProps) {
  const t = texts.detalle;
  return (
    <div className="grid gap-5 sm:grid-cols-3">
      <Campo id="gestion-estado" label={t.estado}>
        <select
          id="gestion-estado"
          value={borrador.estado}
          onChange={(e) => esEstadoReporte(e.target.value) && cambiar({ estado: e.target.value })}
          className={cn(fieldControl, 'h-11')}
        >
          <option value={reporte.estado}>{formatTemplate(t.estadoActual, { estado: TEXTO_ESTADO_REPORTE[reporte.estado] })}</option>
          {reporte.transiciones.map((e) => (
            <option key={e} value={e}>
              {TEXTO_ESTADO_REPORTE[e]}
            </option>
          ))}
        </select>
      </Campo>
      <Campo id="gestion-responsable" label={t.responsable}>
        <select
          id="gestion-responsable"
          value={borrador.responsableAdminId}
          onChange={(e) => cambiar({ responsableAdminId: e.target.value })}
          className={cn(fieldControl, 'h-11')}
        >
          <option value="">{texts.sinResponsable}</option>
          {opcionesResponsable(reporte).map((r) => (
            <option key={r.id} value={r.id}>
              {nombreDe(r)}
            </option>
          ))}
        </select>
      </Campo>
      <Campo id="gestion-compromiso" label={t.compromiso}>
        <input
          id="gestion-compromiso"
          type="date"
          value={borrador.fechaCompromiso}
          onChange={(e) => cambiar({ fechaCompromiso: e.target.value })}
          className={cn(fieldControl, 'h-11')}
        />
      </Campo>
    </div>
  );
}

/** Guardar y el resultado; si otro admin lo cambió antes, el botón para recargar. */
function PieGestion({
  control: { aviso, guardando },
  texts,
}: {
  readonly control: ControlGestion;
  readonly texts: AdminReportesTexts['detalle'];
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" icon="check" cargando={guardando}>
        {guardando ? texts.guardando : texts.guardar}
      </Button>
      {aviso?.recargar && (
        <Button variant="outline" icon="refresh" onClick={() => window.location.reload()}>
          {texts.recargar}
        </Button>
      )}
      {aviso && (
        <p role={aviso.tipo === 'error' ? 'alert' : 'status'} className={aviso.tipo === 'error' ? fieldError : 'text-label text-success'}>
          {aviso.texto}
        </p>
      )}
    </div>
  );
}
