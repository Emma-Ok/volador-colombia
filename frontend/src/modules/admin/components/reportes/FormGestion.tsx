import type { ReporteDetalle } from '@volador/shared';
import { LIMITES_REPORTE, TEXTO_ESTADO_REPORTE, esEstadoReporte } from '@volador/shared/reportes-reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { cardSurface, fieldError } from '@core/ui/tokens';
import type { AdminReportesTexts } from '@modules/admin/data/admin.reportes.data';
import { formatTemplate } from '@modules/admin/lib/admin';
import type { ControlGestion } from '@modules/admin/services/useReporteGestion';
import { Campo } from '@core/ui/molecules/Campo';

export interface FormGestionProps {
  readonly control: ControlGestion;
  readonly texts: AdminReportesTexts;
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
        <Campo id="gestion-accion" etiqueta={t.accion} ayuda={t.accionHint}>
          {(control) => (
            <textarea
              {...control}
              rows={3}
              maxLength={LIMITES_REPORTE.accionCorrectiva}
              value={borrador.accionCorrectiva}
              onChange={(e) => cambiar({ accionCorrectiva: e.target.value })}
              className={cn(control.className, 'py-2')}
            />
          )}
        </Campo>
        <Campo id="gestion-comentario" etiqueta={t.comentario} ayuda={t.comentarioHint}>
          {(control) => (
            <textarea
              {...control}
              rows={2}
              maxLength={LIMITES_REPORTE.comentario}
              value={borrador.comentario}
              onChange={(e) => cambiar({ comentario: e.target.value })}
              className={cn(control.className, 'py-2')}
            />
          )}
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
      <Campo id="gestion-estado" etiqueta={t.estado}>
        {(control) => (
          <select
            {...control}
            value={borrador.estado}
            onChange={(e) => esEstadoReporte(e.target.value) && cambiar({ estado: e.target.value })}
          >
            <option value={reporte.estado}>{formatTemplate(t.estadoActual, { estado: TEXTO_ESTADO_REPORTE[reporte.estado] })}</option>
            {reporte.transiciones.map((e) => (
              <option key={e} value={e}>
                {TEXTO_ESTADO_REPORTE[e]}
              </option>
            ))}
          </select>
        )}
      </Campo>
      <Campo id="gestion-responsable" etiqueta={t.responsable}>
        {(control) => (
          <select {...control} value={borrador.responsableAdminId} onChange={(e) => cambiar({ responsableAdminId: e.target.value })}>
            <option value="">{texts.sinResponsable}</option>
            {opcionesResponsable(reporte).map((r) => (
              <option key={r.id} value={r.id}>
                {nombreDe(r)}
              </option>
            ))}
          </select>
        )}
      </Campo>
      <Campo id="gestion-compromiso" etiqueta={t.compromiso}>
        {(control) => (
          <input {...control} type="date" value={borrador.fechaCompromiso} onChange={(e) => cambiar({ fechaCompromiso: e.target.value })} />
        )}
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
