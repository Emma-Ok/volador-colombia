import { useId, useState } from 'react';
import { REGLAS_CONTRATISTAS } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@core/ui/primitives/dialog';
import { fieldControl, fieldLabel } from '@core/ui/tokens';
import type { AdminContratistaDetalleTexts } from '@modules/admin/domain/types';

interface RechazoDosisDialogProps {
  readonly titulo: string;
  readonly texts: AdminContratistaDetalleTexts;
  readonly ocupado: boolean;
  readonly onConfirmar: (motivo: string) => void;
  readonly onCancelar: () => void;
}

/** Motivo del rechazo de una dosis (mínimo 3 caracteres). Se monta al abrirlo. */
export function RechazoDosisDialog({ titulo, texts, ocupado, onConfirmar, onCancelar }: RechazoDosisDialogProps) {
  const id = useId();
  const [motivo, setMotivo] = useState('');
  const listo = motivo.trim().length >= 3 && !ocupado;
  return (
    <Dialog open onOpenChange={(abierto) => !abierto && !ocupado && onCancelar()}>
      <DialogContent showCloseButton={false} className="rounded-xl bg-surface sm:max-w-md">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (listo) onConfirmar(motivo.trim());
          }}
        >
          <DialogHeader className="text-left">
            <DialogTitle className="text-ink">{titulo}</DialogTitle>
            <DialogDescription className="text-ink-secondary">{texts.vacunas.rechazarAyuda}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-motivo`} className={fieldLabel}>
              {texts.motivoLabel}
            </label>
            <textarea
              id={`${id}-motivo`}
              value={motivo}
              rows={3}
              maxLength={REGLAS_CONTRATISTAS.maxMotivoRechazo}
              onChange={(e) => setMotivo(e.target.value)}
              className={cn(fieldControl, 'py-2')}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onCancelar} disabled={ocupado}>
              {texts.cancelar}
            </Button>
            <Button type="submit" variant="danger" disabled={!listo}>
              {texts.vacunas.rechazarConfirmar}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
