import { useId } from 'react';
import type { EstadoPlazo, PlazoPersona } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { Badge, type BadgeVariant } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@core/ui/primitives/dialog';
import { cardSurface, fieldControl, fieldLabel } from '@core/ui/tokens';
import type { PlazoCapacitacionTexts } from '@modules/admin/data/admin.plazoCapacitacion.data';
import { fechaCorta, textoDias } from '@modules/admin/lib/plazoCapacitacion';
import { mananaBogota, usePlazoPersona } from '@modules/admin/services/usePlazoPersona';

export interface PlazoFichaProps {
  readonly personaId: string;
  readonly plazo: PlazoPersona;
  /** Rol sst y persona activa: puede ampliarlo. El rol consulta solo lo ve. */
  readonly puedeAmpliar: boolean;
  readonly texts: Pick<PlazoCapacitacionTexts, 'ficha' | 'estados'>;
}

const VARIANTE: Readonly<Record<EstadoPlazo, BadgeVariant>> = {
  sin_plazo: 'default',
  en_tiempo: 'default',
  por_vencer: 'warning',
  vencido: 'danger',
  completado: 'success',
};

/** Fecha límite y estado del plazo de la capacitación en la ficha de la persona (trabajador o contratista). */
function PlazoFichaIsla({ personaId, plazo: inicial, puedeAmpliar, texts }: PlazoFichaProps) {
  const control = usePlazoPersona(personaId, inicial);
  const { plazo } = control;
  const { ficha } = texts;
  const id = useId();
  return (
    <section aria-labelledby={`${id}-titulo`} className={cn(cardSurface, 'flex flex-col gap-3 p-4 sm:p-5')} data-plazo-ficha>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${id}-titulo`} className="text-sm font-semibold text-ink">
          {ficha.title}
        </h2>
        <Badge variant={VARIANTE[plazo.estado]}>{texts.estados[plazo.estado]}</Badge>
      </div>
      {plazo.fechaLimite ? (
        <dl className="flex flex-col gap-1 text-sm">
          <div className="flex flex-wrap gap-x-2">
            <dt className="text-ink-subtle">{ficha.fechaLimite}:</dt>
            <dd className="font-mono text-ink tabular-nums">{fechaCorta(plazo.fechaLimite)}</dd>
          </div>
          {plazo.estado !== 'completado' && plazo.diasRestantes !== null && (
            <dd className={cn(plazo.estado === 'vencido' ? 'text-danger' : 'text-ink-secondary')}>
              {textoDias(plazo.diasRestantes, ficha)}
            </dd>
          )}
        </dl>
      ) : (
        <p className="text-sm text-ink-secondary">{plazo.estado === 'completado' ? ficha.sinFecha : ficha.sinInscripcion}</p>
      )}
      {puedeAmpliar && plazo.estado !== 'completado' && (
        <Button variant="outline" size="sm" icon="clock" className="self-start" onClick={control.abrir}>
          {ficha.ampliar}
        </Button>
      )}
      <Dialog open={control.abierto} onOpenChange={(o) => !o && !control.enviando && control.setAbierto(false)}>
        <DialogContent showCloseButton={false} className="rounded-xl bg-surface sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="text-ink">{ficha.ampliarDialog.title}</DialogTitle>
            <DialogDescription className="text-ink-secondary">{ficha.ampliarDialog.message}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-fecha`} className={fieldLabel}>
              {ficha.ampliarDialog.label}
            </label>
            <input
              id={`${id}-fecha`}
              type="date"
              min={mananaBogota()}
              value={control.fecha}
              onChange={(e) => control.setFecha(e.target.value)}
              className={cn(fieldControl, 'h-11 w-48')}
            />
          </div>
          <p role="alert" className={cn('text-sm text-danger', !control.error && 'sr-only')}>
            {control.error}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => control.setAbierto(false)} disabled={control.enviando}>
              {ficha.ampliarDialog.cancel}
            </Button>
            <Button icon="check" onClick={() => void control.ampliar()} cargando={control.enviando} disabled={!control.fecha}>
              {ficha.ampliarDialog.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

export const PlazoFicha = conLimiteDeError(PlazoFichaIsla, 'PlazoFicha');
