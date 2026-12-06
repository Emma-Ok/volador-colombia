import { useId, useState } from 'react';
import type { CertificadoAdmin, TrabajadorBasico } from '@volador/shared';
import { API_ADMIN } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@core/ui/primitives/dialog';
import { cardSurface, focusRing } from '@core/ui/tokens';
import type { AdminContent } from '@modules/admin/domain/types';
import { TrabajadorForm } from '@modules/admin/components/TrabajadorForm';
import { reiniciarTrabajador, revocarCertificado } from '@modules/admin/services/adminApi';

export interface TrabajadorAccionesProps {
  readonly trabajador: TrabajadorBasico;
  readonly certificado: CertificadoAdmin | null;
  /** Sin curso activo no hay nada que reiniciar. */
  readonly puedeReiniciar: boolean;
  readonly texts: Pick<AdminContent, 'detalle' | 'form' | 'tipos'>;
  readonly networkError: string;
}

type Modal = 'editar' | 'reiniciar' | 'revocar' | null;

/**
 * Acciones del detalle (isla): editar datos, reiniciar (reinducción), ver/descargar el PDF y revocar con motivo.
 * Cada acción confirma en un diálogo; al terminar se recarga la página para mostrar el estado del servidor.
 */
export function TrabajadorAcciones({ trabajador, certificado, puedeReiniciar, texts, networkError }: TrabajadorAccionesProps) {
  const t = texts.detalle;
  const id = useId();
  const [modal, setModal] = useState<Modal>(null);
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abrir = (m: Modal) => {
    setModal(m);
    setError(null);
    setMotivo('');
  };

  const terminar = (result: { ok: true } | { ok: false; status: number; message: string }) => {
    if (result.ok) return window.location.reload();
    setEnviando(false);
    if (result.status === 401) return window.location.reload();
    setError(result.status === 0 || !result.message ? networkError : result.message);
  };

  const reiniciar = async () => {
    setEnviando(true);
    terminar(await reiniciarTrabajador(trabajador.id));
  };

  const revocar = async () => {
    if (!certificado) return;
    if (motivo.trim().length < 5) return setError(t.revocarDialog.motivoHint);
    setEnviando(true);
    terminar(await revocarCertificado(certificado.codigo, { motivo: motivo.trim() }));
  };

  const errorEl = (
    <p role="alert" className={cn('text-sm text-red-700', !error && 'sr-only')}>
      {error}
    </p>
  );

  return (
    <section aria-labelledby={`${id}-titulo`} className={cn(cardSurface, 'flex flex-col gap-4 p-4 sm:p-5')}>
      <h2 id={`${id}-titulo`} className="text-sm font-semibold text-zinc-900">
        {t.acciones.title}
      </h2>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" icon="pencil" onClick={() => abrir('editar')}>
          {t.acciones.editar}
        </Button>
        {puedeReiniciar && (
          <Button variant="outline" icon="refresh" onClick={() => abrir('reiniciar')}>
            {t.acciones.reiniciar}
          </Button>
        )}
      </div>
      {puedeReiniciar && <p className="-mt-2 text-xs text-pretty text-zinc-500">{t.acciones.reiniciarHint}</p>}
      {certificado && (
        <div className="flex flex-wrap gap-2 border-t border-zinc-100 pt-4">
          <Button href={API_ADMIN.certificadoPdf(certificado.codigo, true)} variant="outline" icon="eye" external>
            {t.acciones.verPdf}
          </Button>
          <Button href={API_ADMIN.certificadoPdf(certificado.codigo)} variant="outline" icon="download" download>
            {t.acciones.descargarPdf}
          </Button>
          {!certificado.revocado && (
            <Button variant="danger" icon="ban" onClick={() => abrir('revocar')}>
              {t.acciones.revocar}
            </Button>
          )}
        </div>
      )}

      <Dialog open={modal === 'editar'} onOpenChange={(o) => !o && setModal(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-xl bg-white sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="text-zinc-900">{t.editarDialog.title}</DialogTitle>
            <DialogDescription className="sr-only">{trabajador.nombre}</DialogDescription>
          </DialogHeader>
          <TrabajadorForm
            inicial={trabajador}
            texts={texts.form}
            tipos={texts.tipos}
            networkError={networkError}
            onCancel={() => setModal(null)}
            onSaved={() => window.location.reload()}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={modal === 'reiniciar'} onOpenChange={(o) => !o && !enviando && setModal(null)}>
        <DialogContent showCloseButton={false} className="rounded-xl bg-white sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="text-zinc-900">{t.reiniciarDialog.title}</DialogTitle>
            <DialogDescription className="text-zinc-600">{t.reiniciarDialog.message}</DialogDescription>
          </DialogHeader>
          {errorEl}
          <DialogFooter>
            <Button variant="outline" onClick={() => setModal(null)} disabled={enviando}>
              {t.reiniciarDialog.cancel}
            </Button>
            <Button icon="refresh" onClick={() => void reiniciar()} disabled={enviando} aria-disabled={enviando}>
              {t.reiniciarDialog.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={modal === 'revocar'} onOpenChange={(o) => !o && !enviando && setModal(null)}>
        <DialogContent showCloseButton={false} className="rounded-xl bg-white sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="text-zinc-900">{t.revocarDialog.title}</DialogTitle>
            <DialogDescription className="text-zinc-600">{t.revocarDialog.message}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-motivo`} className="text-sm font-medium text-zinc-900">
              {t.revocarDialog.motivoLabel}
            </label>
            <textarea
              id={`${id}-motivo`}
              rows={3}
              maxLength={500}
              value={motivo}
              onChange={(e) => {
                setMotivo(e.target.value);
                setError(null);
              }}
              aria-describedby={`${id}-motivo-hint`}
              aria-required
              className={cn('w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900', focusRing)}
            />
            <p id={`${id}-motivo-hint`} className="text-xs text-zinc-500">
              {t.revocarDialog.motivoHint}
            </p>
          </div>
          {errorEl}
          <DialogFooter>
            <Button variant="outline" onClick={() => setModal(null)} disabled={enviando}>
              {t.revocarDialog.cancel}
            </Button>
            <Button variant="danger" icon="ban" onClick={() => void revocar()} disabled={enviando} aria-disabled={enviando}>
              {t.revocarDialog.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
