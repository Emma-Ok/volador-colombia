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

/** Dónde va la isla en la ficha: "Editar datos" en el encabezado, reiniciar y el certificado en sus pestañas. */
export type GrupoAcciones = 'editar' | 'reiniciar' | 'certificado';

export interface TrabajadorAccionesProps {
  readonly grupo: GrupoAcciones;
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
 * Acciones del detalle (isla), por grupo: editar datos, reiniciar (reinducción) o ver/descargar el PDF y revocar.
 * Cada acción confirma en un diálogo; al terminar se recarga la página para mostrar el estado del servidor.
 */
function TrabajadorAccionesIsla({
  grupo,
  trabajador,
  certificado,
  puedeReiniciar,
  soloLectura,
  texts,
  networkError,
}: TrabajadorAccionesProps) {
  const t = texts.detalle;
  const [modal, setModal] = useState<Modal>(null);
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abrir = (m: Modal) => {
    setModal(m);
    setError(null);
    setMotivo('');
  };
  const cerrar = () => setModal(null);
  const escribirMotivo = (m: string) => {
    setMotivo(m);
    setError(null);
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
    <>
      <BotonesAcciones
        grupo={grupo}
        t={t}
        certificado={certificado}
        puedeReiniciar={puedeReiniciar}
        soloLectura={soloLectura}
        onAbrir={abrir}
      />

      <DialogoEditar abierto={modal === 'editar'} trabajador={trabajador} texts={texts} networkError={networkError} onCerrar={cerrar} />

      <DialogoReiniciar
        abierto={modal === 'reiniciar'}
        t={t.reiniciarDialog}
        enviando={enviando}
        error={errorEl}
        onCerrar={cerrar}
        onConfirmar={() => void reiniciar()}
      />

      <DialogoRevocar
        abierto={modal === 'revocar'}
        t={t.revocarDialog}
        motivo={motivo}
        enviando={enviando}
        error={errorEl}
        onMotivo={escribirMotivo}
        onCerrar={cerrar}
        onConfirmar={() => void revocar()}
      />
    </>
  );
}

type TextosDetalle = TrabajadorAccionesProps['texts']['detalle'];

interface BotonesAccionesProps extends Pick<TrabajadorAccionesProps, 'grupo' | 'certificado' | 'puedeReiniciar' | 'soloLectura'> {
  readonly t: TextosDetalle;
  readonly onAbrir: (modal: Modal) => void;
}

/** Los botones del grupo; en solo lectura (rol consulta o persona retirada) queda ver y descargar el certificado. */
function BotonesAcciones({ grupo, t, certificado, puedeReiniciar, soloLectura, onAbrir }: BotonesAccionesProps) {
  if (grupo === 'certificado') {
    return certificado && <BotonesCertificado t={t} certificado={certificado} soloLectura={soloLectura} onAbrir={onAbrir} />;
  }
  if (soloLectura) return null;
  if (grupo === 'editar') {
    return (
      <Button variant="outline" icon="pencil" onClick={() => onAbrir('editar')}>
        {t.acciones.editar}
      </Button>
    );
  }
  if (!puedeReiniciar) return null;
  return (
    <div className={cn(cardSurface, 'flex flex-col items-start gap-2 p-4 sm:p-5')}>
      <Button variant="outline" icon="refresh" onClick={() => onAbrir('reiniciar')}>
        {t.acciones.reiniciar}
      </Button>
      <p className="text-xs text-pretty text-ink-subtle">{t.acciones.reiniciarHint}</p>
    </div>
  );
}

interface BotonesCertificadoProps extends Pick<BotonesAccionesProps, 't' | 'soloLectura' | 'onAbrir'> {
  readonly certificado: CertificadoAdmin;
}

/** Ver / descargar el PDF y revocarlo (si no está revocado). */
function BotonesCertificado({ t, certificado, soloLectura, onAbrir }: BotonesCertificadoProps) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button href={API_ADMIN.certificadoPdf(certificado.codigo, true)} variant="outline" icon="eye" external>
        {t.acciones.verPdf}
      </Button>
      <Button href={API_ADMIN.certificadoPdf(certificado.codigo)} variant="outline" icon="download" download>
        {t.acciones.descargarPdf}
      </Button>
      {!certificado.revocado && !soloLectura && (
        <Button variant="danger" icon="ban" onClick={() => onAbrir('revocar')}>
          {t.acciones.revocar}
        </Button>
      )}
    </div>
  );
}

interface DialogoReiniciarProps {
  readonly abierto: boolean;
  readonly t: TextosDetalle['reiniciarDialog'];
  readonly enviando: boolean;
  readonly error: ReactNode;
  readonly onCerrar: () => void;
  readonly onConfirmar: () => void;
}

/** Confirmación de la reinducción. */
function DialogoReiniciar({ abierto, t, enviando, error, onCerrar, onConfirmar }: DialogoReiniciarProps) {
  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && !enviando && onCerrar()}>
      <DialogContent showCloseButton={false} className="rounded-xl bg-surface sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle className="text-ink">{t.title}</DialogTitle>
          <DialogDescription className="text-ink-secondary">{t.message}</DialogDescription>
        </DialogHeader>
        {error}
        <DialogFooter>
          <Button variant="outline" onClick={onCerrar} disabled={enviando}>
            {t.cancel}
          </Button>
          <Button icon="refresh" onClick={onConfirmar} cargando={enviando}>
            {t.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
          <Button variant="danger" icon="ban" onClick={onConfirmar} cargando={enviando}>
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
