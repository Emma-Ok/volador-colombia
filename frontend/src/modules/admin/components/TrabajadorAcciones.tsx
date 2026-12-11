import { useId, useState, type ReactNode } from 'react';
import type { CertificadoAdmin, TrabajadorBasico } from '@volador/shared';
import { API_ADMIN } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@core/ui/primitives/dialog';
import { cardSurface, fieldControl } from '@core/ui/tokens';
import type { AdminContent } from '@modules/admin/domain/types';
import { TrabajadorForm } from '@modules/admin/components/TrabajadorForm';
import { reiniciarTrabajador, revocarCertificado } from '@modules/admin/services/adminApi';
import { mensajeDeError } from '@core/api/mensajes';
import type { FalloApi } from '@core/api/cliente';
import { conLimiteDeError } from '@core/ui/LimiteDeError';

export interface TrabajadorAccionesProps {
  readonly trabajador: TrabajadorBasico;
  readonly certificado: CertificadoAdmin | null;
  /** Sin curso activo no hay nada que reiniciar. */
  readonly puedeReiniciar: boolean;
  /** Persona retirada o rol consulta: solo queda ver y descargar el certificado. */
  readonly soloLectura: boolean;
  readonly texts: Pick<AdminContent, 'detalle' | 'form' | 'tipos'>;
  readonly networkError: string;
}

type Modal = 'editar' | 'reiniciar' | 'revocar' | null;

/**
 * Acciones del detalle (isla): editar datos, reiniciar (reinducción), ver/descargar el PDF y revocar con motivo.
 * Cada acción confirma en un diálogo; al terminar se recarga la página para mostrar el estado del servidor.
 */
function TrabajadorAccionesIsla({ trabajador, certificado, puedeReiniciar, soloLectura, texts, networkError }: TrabajadorAccionesProps) {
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

  const terminar = (result: { readonly ok: true } | FalloApi) => {
    if (result.ok) return window.location.reload();
    setEnviando(false);
    if (result.status === 401) return window.location.reload();
    setError(mensajeDeError(result, { respaldo: networkError }));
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
    <p role="alert" className={cn('text-sm text-danger', !error && 'sr-only')}>
      {error}
    </p>
  );

  return (
    <section aria-labelledby={`${id}-titulo`} className={cn(cardSurface, 'flex flex-col gap-4 p-4 sm:p-5')}>
      <h2 id={`${id}-titulo`} className="text-sm font-semibold text-ink">
        {t.acciones.title}
      </h2>
      <BotonesAcciones t={t} certificado={certificado} puedeReiniciar={puedeReiniciar} soloLectura={soloLectura} onAbrir={abrir} />

      <DialogoEditar
        abierto={modal === 'editar'}
        trabajador={trabajador}
        texts={texts}
        networkError={networkError}
        onCerrar={() => setModal(null)}
      />

      <Dialog open={modal === 'reiniciar'} onOpenChange={(o) => !o && !enviando && setModal(null)}>
        <DialogContent showCloseButton={false} className="rounded-xl bg-surface sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="text-ink">{t.reiniciarDialog.title}</DialogTitle>
            <DialogDescription className="text-ink-secondary">{t.reiniciarDialog.message}</DialogDescription>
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

      <DialogoRevocar
        abierto={modal === 'revocar'}
        t={t.revocarDialog}
        motivo={motivo}
        enviando={enviando}
        error={errorEl}
        onMotivo={(m) => {
          setMotivo(m);
          setError(null);
        }}
        onCerrar={() => setModal(null)}
        onConfirmar={() => void revocar()}
      />
    </section>
  );
}

type TextosDetalle = TrabajadorAccionesProps['texts']['detalle'];

interface BotonesAccionesProps {
  readonly t: TextosDetalle;
  readonly certificado: CertificadoAdmin | null;
  readonly puedeReiniciar: boolean;
  readonly soloLectura: boolean;
  readonly onAbrir: (modal: Modal) => void;
}

/** Editar y reiniciar; con certificado, ver / descargar el PDF y revocarlo (si no está revocado). */
function BotonesAcciones({ t, certificado, puedeReiniciar, soloLectura, onAbrir }: BotonesAccionesProps) {
  const abrir = onAbrir;
  return (
    <>
      {!soloLectura && <BotonesEdicion t={t} puedeReiniciar={puedeReiniciar} onAbrir={abrir} />}
      {certificado && (
        <div className={cn('flex flex-wrap gap-2', !soloLectura && 'border-t border-line-soft pt-4')}>
          <Button href={API_ADMIN.certificadoPdf(certificado.codigo, true)} variant="outline" icon="eye" external>
            {t.acciones.verPdf}
          </Button>
          <Button href={API_ADMIN.certificadoPdf(certificado.codigo)} variant="outline" icon="download" download>
            {t.acciones.descargarPdf}
          </Button>
          {!certificado.revocado && !soloLectura && (
            <Button variant="danger" icon="ban" onClick={() => abrir('revocar')}>
              {t.acciones.revocar}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

type BotonesEdicionProps = Pick<BotonesAccionesProps, 't' | 'puedeReiniciar' | 'onAbrir'>;

function BotonesEdicion({ t, puedeReiniciar, onAbrir: abrir }: BotonesEdicionProps) {
  return (
    <>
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
      {puedeReiniciar && <p className="-mt-2 text-xs text-pretty text-ink-subtle">{t.acciones.reiniciarHint}</p>}
    </>
  );
}

interface DialogoRevocarProps {
  readonly abierto: boolean;
  readonly t: TextosDetalle['revocarDialog'];
  readonly motivo: string;
  readonly enviando: boolean;
  readonly error: ReactNode;
  readonly onMotivo: (motivo: string) => void;
  readonly onCerrar: () => void;
  readonly onConfirmar: () => void;
}

/** Confirmación de la revocación con el motivo (obligatorio, mínimo 5 caracteres). */
function DialogoRevocar({ abierto, t, motivo, enviando, error, onMotivo, onCerrar, onConfirmar }: DialogoRevocarProps) {
  const id = useId();
  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && !enviando && onCerrar()}>
      <DialogContent showCloseButton={false} className="rounded-xl bg-surface sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle className="text-ink">{t.title}</DialogTitle>
          <DialogDescription className="text-ink-secondary">{t.message}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-motivo`} className="text-sm font-medium text-ink">
            {t.motivoLabel}
          </label>
          <textarea
            id={`${id}-motivo`}
            rows={3}
            maxLength={500}
            value={motivo}
            onChange={(e) => onMotivo(e.target.value)}
            aria-describedby={`${id}-motivo-hint`}
            aria-required
            className={cn(fieldControl, 'py-2')}
          />
          <p id={`${id}-motivo-hint`} className="text-xs text-ink-subtle">
            {t.motivoHint}
          </p>
        </div>
        {error}
        <DialogFooter>
          <Button variant="outline" onClick={onCerrar} disabled={enviando}>
            {t.cancel}
          </Button>
          <Button variant="danger" icon="ban" onClick={onConfirmar} disabled={enviando} aria-disabled={enviando}>
            {t.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface DialogoEditarProps {
  readonly abierto: boolean;
  readonly trabajador: TrabajadorBasico;
  readonly texts: TrabajadorAccionesProps['texts'];
  readonly networkError: string;
  readonly onCerrar: () => void;
}

/** Edición de los datos del trabajador (al guardar se recarga la página). */
function DialogoEditar({ abierto, trabajador, texts, networkError, onCerrar }: DialogoEditarProps) {
  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-xl bg-surface sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle className="text-ink">{texts.detalle.editarDialog.title}</DialogTitle>
          <DialogDescription className="sr-only">{trabajador.nombre}</DialogDescription>
        </DialogHeader>
        <TrabajadorForm
          inicial={trabajador}
          texts={texts.form}
          tipos={texts.tipos}
          networkError={networkError}
          onCancel={onCerrar}
          onSaved={() => window.location.reload()}
        />
      </DialogContent>
    </Dialog>
  );
}

export const TrabajadorAcciones = conLimiteDeError(TrabajadorAccionesIsla, 'TrabajadorAcciones');
