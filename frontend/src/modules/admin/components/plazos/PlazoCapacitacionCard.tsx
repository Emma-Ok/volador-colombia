import { useId } from 'react';
import type { PlazoCapacitacionEmpresa } from '@volador/shared';
import { LIMITES_PLAZO_CAPACITACION } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@core/ui/primitives/dialog';
import { cardSurface, fieldControl, fieldError, fieldHint, fieldLabel } from '@core/ui/tokens';
import { Aviso } from '@modules/admin/components/reportes/Aviso';
import type { PlazoCapacitacionTexts } from '@modules/admin/data/admin.plazoCapacitacion.data';
import { formatTemplate } from '@modules/admin/lib/admin';
import { usePlazoCapacitacion } from '@modules/admin/services/usePlazoCapacitacion';

export interface PlazoCapacitacionCardProps {
  readonly datos: PlazoCapacitacionEmpresa;
  readonly texts: PlazoCapacitacionTexts['config'];
}

type Control = ReturnType<typeof usePlazoCapacitacion>;

/** Plazo para completar la capacitación (isla de Plazos, solo rol sst): se guarda aparte de los demás plazos. */
function PlazoCapacitacionIsla({ datos, texts }: PlazoCapacitacionCardProps) {
  const control = usePlazoCapacitacion(datos, texts);
  const { guardado, ocupado, aviso, puedeGuardar, puedeAplicar } = control;
  const id = useId();
  const n = guardado.pendientesSinFecha;
  return (
    <section aria-labelledby={`${id}-titulo`} className={cn(cardSurface, 'flex flex-col gap-4 p-4 sm:p-6')} data-plazo-capacitacion>
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-titulo`} className="text-heading font-semibold text-ink">
          {texts.title}
        </h2>
        <p className="text-label text-ink-secondary">{texts.intro}</p>
      </div>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void control.guardar();
        }}
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <Campo campo="dias" control={control} texts={texts} />
          <Campo campo="aviso" control={control} texts={texts} />
        </div>
        <p className={fieldHint}>{texts.fijas}</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" icon="check" cargando={ocupado && !control.confirmando} disabled={!puedeGuardar}>
            {ocupado ? texts.guardando : texts.guardar}
          </Button>
          {puedeAplicar && (
            <Button type="button" variant="outline" icon="clock" disabled={ocupado} onClick={() => control.setConfirmando(true)}>
              {n === 1 ? texts.aplicarUna : formatTemplate(texts.aplicar, { n })}
            </Button>
          )}
          <Aviso aviso={aviso} />
        </div>
      </form>
      <Dialog open={control.confirmando} onOpenChange={(o) => !o && !ocupado && control.setConfirmando(false)}>
        <DialogContent showCloseButton={false} className="rounded-xl bg-surface sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="text-ink">{texts.aplicarDialog.title}</DialogTitle>
            <DialogDescription className="text-ink-secondary">
              {formatTemplate(texts.aplicarDialog.message, { dias: guardado.diasParaCompletar ?? 0 })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => control.setConfirmando(false)} disabled={ocupado}>
              {texts.aplicarDialog.cancel}
            </Button>
            <Button icon="clock" onClick={() => void control.aplicar()} cargando={ocupado}>
              {texts.aplicarDialog.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

const LIMITES = { dias: LIMITES_PLAZO_CAPACITACION.diasParaCompletar, aviso: LIMITES_PLAZO_CAPACITACION.avisoDiasAntes } as const;

function Campo({
  campo,
  control,
  texts,
}: {
  readonly campo: 'dias' | 'aviso';
  readonly control: Control;
  readonly texts: PlazoCapacitacionCardProps['texts'];
}) {
  const id = useId();
  const { label, ayuda, unidad } = texts[campo];
  const error = control.errores[campo];
  const describe = error ? `${id}-ayuda ${id}-error` : `${id}-ayuda`;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={fieldLabel}>
        {label} ({unidad})
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        name={campo}
        min={LIMITES[campo].min}
        max={LIMITES[campo].max}
        value={control.borrador[campo]}
        aria-invalid={error ? true : undefined}
        aria-describedby={describe}
        onChange={(e) => control.cambiar({ [campo]: e.target.value })}
        className={cn(fieldControl, 'h-11 w-32')}
      />
      <p id={`${id}-ayuda`} className={fieldHint}>
        {ayuda}
      </p>
      {error && (
        <p id={`${id}-error`} role="alert" className={fieldError}>
          {error}
        </p>
      )}
    </div>
  );
}

export const PlazoCapacitacionCard = conLimiteDeError(PlazoCapacitacionIsla, 'PlazoCapacitacionCard');
