import { useId, useState } from 'react';
import type { ContratistaDetalle, RequisitoAdmin } from '@volador/shared';
import {
  type AccionRequisito,
  type EstadoRequisito,
  REGLAS_CONTRATISTAS,
  type RolAdmin,
  claseRiesgoRomana,
  esRequisitoSensible,
} from '@volador/shared/reglas';
import { toast } from 'sonner';
import { cn } from '@core/lib/cn';
import { formatFileSize } from '@core/lib/format';
import { Badge, type BadgeVariant } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { cardSurface, fieldControl, fieldLabel } from '@core/ui/tokens';
import type { AdminContratistaDetalleTexts } from '@modules/admin/domain/types';
import { formatFecha, formatFechaHora, formatTemplate, ingresarAdminHref } from '@modules/admin/lib/admin';
import { type AdminResult, enlaceArchivoContratista, revisarRequisito } from '@modules/admin/services/adminApi';
import { ConceptoMedico } from '@modules/admin/components/contratistas/ConceptoMedico';
import { CertificadoIngresoCard } from '@modules/admin/components/CertificadoIngreso';
import { conLimiteDeError } from '@core/ui/LimiteDeError';

export interface ContratistaRevisionProps {
  readonly detalle: ContratistaDetalle;
  /** Solo `sst` ve los soportes y las acciones (el servidor responde 403 al rol consulta). */
  readonly rol: RolAdmin;
  readonly texts: AdminContratistaDetalleTexts;
}

const VARIANTE: Readonly<Record<EstadoRequisito, BadgeVariant>> = {
  pendiente: 'default',
  enviado: 'warning',
  no_posee: 'warning',
  aprobado: 'success',
  rechazado: 'danger',
};

/**
 * Revisión del responsable SST: cada requisito con sus soportes (enlace firmado de 60 s) y Aprobar / Rechazar con
 * motivo / Aceptar novedad; y el certificado de ingreso (vigencia, descarga y envío por correo). Cada acción
 * devuelve el detalle recalculado por el servidor. El rol consulta solo ve el estado (sin soportes ni acciones).
 */
function ContratistaRevisionIsla({ detalle: inicial, rol, texts }: ContratistaRevisionProps) {
  const [detalle, setDetalle] = useState(inicial);
  const revisa = rol === 'sst';
  // Retirado: los soportes se siguen abriendo, pero ya no se revisa ni se certifica (el servidor responde 409).
  const retirada = inicial.situacion.situacion === 'retirado';
  const edita = revisa && !retirada;

  /** `null` si salió bien; si no, el mensaje para mostrar. */
  function resultado<T>(result: AdminResult<T>, alExito: (data: T) => void): string | null {
    if (result.ok) {
      alExito(result.data);
      return null;
    }
    return problemaDe(result, texts);
  }

  const revisar = async (requisito: string, accion: AccionRequisito, motivo?: string): Promise<string | null> => {
    const result = await revisarRequisito(detalle.id, requisito, accion, motivo);
    return resultado(result, (data) => {
      setDetalle(data);
      toast.success(mensajeRevision(accion, texts), { id: `requisito-${requisito}` });
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="requisitos-titulo" className={cn(cardSurface, 'p-4 sm:p-5')} data-admin-requisitos>
        <h2 id="requisitos-titulo" className="text-sm font-semibold text-ink">
          {texts.requisitosTitle}
        </h2>
        <p className="mt-1 text-sm text-ink-secondary" data-solo-lectura={revisa ? undefined : true}>
          {introDe(texts, revisa, retirada)}
        </p>
        {detalle.documentosPendientes.length > 0 && (
          <p className="mt-2 text-sm font-medium text-warning" data-documentos-pendientes>
            {formatTemplate(texts.documentosPendientes, { documentos: detalle.documentosPendientes.join(', ') })}
          </p>
        )}
        <ul className="mt-3 flex flex-col">
          {detalle.requisitos.map((r) => (
            <RequisitoFila key={r.requisito} requisito={r} texts={texts} revisar={revisar} revisa={revisa} edita={edita} />
          ))}
        </ul>
      </section>
      <CertificadoIngresoCard detalle={detalle} texts={texts} resultado={resultado} onDetalle={setDetalle} revisa={edita} />
    </div>
  );
}

function introDe(texts: AdminContratistaDetalleTexts, revisa: boolean, retirada: boolean): string {
  if (!revisa) return texts.soloLectura;
  return retirada ? texts.soloLecturaRetirado : texts.requisitosIntro;
}

type Revisar = (requisito: string, accion: AccionRequisito, motivo?: string) => Promise<string | null>;

interface RequisitoFilaProps {
  readonly requisito: RequisitoAdmin;
  readonly texts: AdminContratistaDetalleTexts;
  readonly revisar: Revisar;
  /** Rol SST: abre soportes. */
  readonly revisa: boolean;
  /** Rol SST y persona activa: aprueba, rechaza y acepta novedades. */
  readonly edita: boolean;
}

function mensajeRevision(accion: AccionRequisito, texts: AdminContratistaDetalleTexts): string {
  if (accion === 'aprobar') return texts.toastAprobado;
  return accion === 'rechazar' ? texts.toastRechazado : texts.toastNovedad;
}

/** Qué puede hacer el rol SST con el requisito en su estado actual. */
function accionesDe(r: RequisitoAdmin, revisa: boolean) {
  return {
    aprobar: revisa && (r.estado === 'enviado' || (r.estado === 'rechazado' && r.archivos.length > 0)),
    rechazar: revisa && r.estado !== 'pendiente' && r.estado !== 'rechazado',
    aceptar: revisa && r.estado === 'no_posee' && !r.novedadAceptada,
    /** La fila de botones (puede quedar vacía si el requisito ya está rechazado sin soportes nuevos). */
    fila: revisa && r.estado !== 'pendiente',
  };
}

/** Error para mostrar de una respuesta fallida (la sesión vencida lleva a ingresar). */
function problemaDe(
  result: { readonly status: number; readonly message?: string | undefined },
  texts: AdminContratistaDetalleTexts,
): string {
  if (result.status === 401) window.location.assign(ingresarAdminHref(window.location.pathname));
  return result.status === 0 || !result.message ? texts.networkError : result.message;
}

function RequisitoFila({ requisito: r, texts, revisar, revisa, edita }: RequisitoFilaProps) {
  const [ocupado, setOcupado] = useState(false);
  const [rechazando, setRechazando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [abriendo, setAbriendo] = useState<string | null>(null);

  const ejecutar = async (accion: AccionRequisito, m?: string) => {
    if (ocupado) return;
    setOcupado(true);
    const problema = await revisar(r.requisito, accion, m);
    setOcupado(false);
    setError(problema);
    if (!problema) {
      setRechazando(false);
      setMotivo('');
    }
  };

  const abrir = async (archivoId: string) => {
    if (abriendo) return;
    setAbriendo(archivoId);
    const result = await enlaceArchivoContratista(archivoId);
    setAbriendo(null);
    if (result.ok) {
      window.open(result.data.url, '_blank', 'noopener,noreferrer');
      return;
    }
    const problema = problemaDe(result, texts);
    if (result.status !== 401) setError(problema);
  };

  const puede = accionesDe(r, edita);
  const hayAcciones = puede.aprobar || puede.fila || puede.aceptar;

  return (
    <li className="flex flex-col gap-2 border-t border-line-soft py-3" data-requisito={r.requisito} data-estado={r.estado}>
      <EncabezadoRequisito r={r} texts={texts} />
      <ArchivosRequisito r={r} texts={texts} revisa={revisa} abriendo={abriendo} onAbrir={(archivoId) => void abrir(archivoId)} />
      {rechazando && revisa && (
        <FormRechazo
          texts={texts}
          ocupado={ocupado}
          motivo={motivo}
          onMotivo={setMotivo}
          onRechazar={() => void ejecutar('rechazar', motivo)}
          onCancelar={() => setRechazando(false)}
        />
      )}
      {!(rechazando && revisa) && hayAcciones && (
        <div className="flex flex-wrap gap-2">
          {puede.aprobar && (
            <Button size="sm" icon="check" disabled={ocupado} onClick={() => void ejecutar('aprobar')}>
              {texts.aprobar}
            </Button>
          )}
          {puede.aceptar && (
            <Button size="sm" icon="check" disabled={ocupado} onClick={() => void ejecutar('aceptar-novedad')}>
              {texts.aceptarNovedad}
            </Button>
          )}
          {puede.rechazar && (
            <Button variant="outline" size="sm" icon="x" disabled={ocupado} onClick={() => setRechazando(true)}>
              {texts.rechazar}
            </Button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </li>
  );
}

interface PiezaRequisitoProps {
  readonly r: RequisitoAdmin;
  readonly texts: AdminContratistaDetalleTexts;
}

/** Nombre, estado, vigencia, novedad y motivo del rechazo anterior. */
function EncabezadoRequisito({ r, texts }: PiezaRequisitoProps) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm font-medium text-ink">{texts.nombres[r.requisito]}</p>
        <Badge variant={VARIANTE[r.estado]}>{texts.estados[r.estado]}</Badge>
        {r.estadoVacuna && <Badge>{texts.estadosVacuna[r.estadoVacuna]}</Badge>}
        {r.novedadAceptada && <Badge variant="success">{texts.novedadAceptada}</Badge>}
      </div>
      {r.fechaVigencia && (
        <p className="text-xs text-ink-secondary">{formatTemplate(texts.vigenteHasta, { fecha: formatFecha(r.fechaVigencia) })}</p>
      )}
      {r.estado === 'no_posee' && (
        <p className="text-sm text-ink-secondary">
          {r.noPoseeMotivo ? formatTemplate(texts.novedad, { motivo: r.noPoseeMotivo }) : texts.novedadSinMotivo}
        </p>
      )}
      {r.rechazoMotivo && <p className="text-xs text-danger">{formatTemplate(texts.rechazoAnterior, { motivo: r.rechazoMotivo })}</p>}
    </>
  );
}

interface ArchivosRequisitoProps extends PiezaRequisitoProps {
  readonly revisa: boolean;
  readonly abriendo: string | null;
  readonly onAbrir: (archivoId: string) => void;
}

/** Fecha de la dosis (vacunas) o clase de riesgo y expedición (ARL). */
function detalleArchivo({ fecha, arl }: RequisitoAdmin['archivos'][number], texts: AdminContratistaDetalleTexts): string {
  if (fecha) return ` · ${formatTemplate(texts.aplicada, { fecha: formatFecha(fecha) })}`;
  if (!arl) return '';
  const datos = { clase: claseRiesgoRomana(arl.claseRiesgo), fecha: formatFecha(arl.fechaExpedicion) };
  return ` · ${formatTemplate(texts.claseExpedida, datos)}`;
}

/** Soportes subidos; el rol SST los abre con un enlace firmado de 60 s. */
function ArchivosRequisito({ r, texts, revisa, abriendo, onAbrir }: ArchivosRequisitoProps) {
  const sensible = esRequisitoSensible(r.requisito);
  if (sensible && !revisa) return <p className="text-xs text-ink-subtle">{texts.soloSst}</p>;
  if (r.archivos.length === 0) {
    return r.estado === 'no_posee' ? null : <p className="text-xs text-ink-subtle">{texts.sinArchivos}</p>;
  }
  return (
    <ul className="flex flex-col gap-1">
      {r.archivos.map((a) => (
        <li key={a.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <Icon name={a.tipo === 'application/pdf' ? 'file-pdf' : 'file-text'} className="size-4 shrink-0 text-ink-subtle" />
          {a.dosis !== null && <span className="font-medium text-ink">{formatTemplate(texts.dosis, { n: a.dosis })}</span>}
          <span className="min-w-0 truncate text-ink-secondary">{a.nombre}</span>
          <span className="font-mono text-xs text-ink-subtle">
            {formatFileSize(a.bytes)} · {formatFechaHora(a.subidoAt)}
            {detalleArchivo(a, texts)}
          </span>
          {revisa && (
            <Button variant="ghost" size="sm" icon="eye" disabled={abriendo !== null} onClick={() => onAbrir(a.id)}>
              {abriendo === a.id ? texts.abriendo : texts.ver}
            </Button>
          )}
          {sensible && <ConceptoMedico archivoId={a.id} texts={texts} problemaDe={(fallo) => problemaDe(fallo, texts)} />}
        </li>
      ))}
    </ul>
  );
}

interface FormRechazoProps {
  readonly texts: AdminContratistaDetalleTexts;
  readonly ocupado: boolean;
  /** Se conserva al cancelar (vuelve a aparecer al reabrir). */
  readonly motivo: string;
  readonly onMotivo: (motivo: string) => void;
  readonly onRechazar: () => void;
  readonly onCancelar: () => void;
}

/** Motivo del rechazo (mínimo 3 caracteres) y confirmación. */
function FormRechazo({ texts, ocupado, motivo, onMotivo, onRechazar, onCancelar }: FormRechazoProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-line p-3">
      <label htmlFor={`${id}-motivo`} className={fieldLabel}>
        {texts.motivoLabel}
      </label>
      <textarea
        id={`${id}-motivo`}
        value={motivo}
        rows={2}
        maxLength={REGLAS_CONTRATISTAS.maxMotivoRechazo}
        onChange={(e) => onMotivo(e.target.value)}
        aria-describedby={`${id}-hint`}
        className={cn(fieldControl, 'py-2')}
      />
      <p id={`${id}-hint`} className="text-xs text-ink-subtle">
        {texts.motivoHint}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="danger" size="sm" disabled={ocupado || motivo.trim().length < 3} onClick={onRechazar}>
          {texts.confirmarRechazo}
        </Button>
        <Button variant="ghost" size="sm" onClick={onCancelar}>
          {texts.cancelar}
        </Button>
      </div>
    </div>
  );
}

export const ContratistaRevision = conLimiteDeError(ContratistaRevisionIsla, 'ContratistaRevision');
