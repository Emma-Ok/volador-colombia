import { useId, useState, type ReactNode } from 'react';
import type { ContratistaDetalle, RequisitoAdmin } from '@volador/shared';
import { API_ADMIN, REGLAS_CONTRATISTAS, type AccionRequisito, type EstadoRequisito, type RolAdmin } from '@volador/shared/reglas';
import { toast } from 'sonner';
import { cn } from '@core/lib/cn';
import { formatFileSize } from '@core/lib/format';
import { Badge, type BadgeVariant } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { cardSurface, fieldControl, fieldLabel } from '@core/ui/tokens';
import type { AdminContratistaDetalleTexts } from '@modules/admin/domain/types';
import { formatFecha, formatFechaHora, formatTemplate, ingresarAdminHref } from '@modules/admin/lib/admin';
import {
  enlaceArchivoContratista,
  enviarCertificadoIngreso,
  generarCertificadoIngreso,
  revisarRequisito,
  type AdminResult,
} from '@modules/admin/services/adminApi';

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

const VIGENCIAS = [3, 6, 12, 18, 24] as const;

/**
 * Revisión del responsable SST: cada requisito con sus soportes (enlace firmado de 60 s) y Aprobar / Rechazar con
 * motivo / Aceptar novedad; y el certificado de ingreso (vigencia, descarga y envío por correo). Cada acción
 * devuelve el detalle recalculado por el servidor. El rol consulta solo ve el estado (sin soportes ni acciones).
 */
export function ContratistaRevision({ detalle: inicial, rol, texts }: ContratistaRevisionProps) {
  const [detalle, setDetalle] = useState(inicial);
  const revisa = rol === 'sst';

  /** `null` si salió bien; si no, el mensaje para mostrar. */
  function resultado<T>(result: AdminResult<T>, alExito: (data: T) => void): string | null {
    if (result.ok) {
      alExito(result.data);
      return null;
    }
    if (result.status === 401) window.location.assign(ingresarAdminHref(window.location.pathname));
    return result.status === 0 || !result.message ? texts.networkError : result.message;
  }

  const revisar = async (requisito: string, accion: AccionRequisito, motivo?: string): Promise<string | null> => {
    const result = await revisarRequisito(detalle.id, requisito, accion, motivo);
    return resultado(result, (data) => {
      setDetalle(data);
      const mensaje = accion === 'aprobar' ? texts.toastAprobado : accion === 'rechazar' ? texts.toastRechazado : texts.toastNovedad;
      toast.success(mensaje, { id: `requisito-${requisito}` });
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="requisitos-titulo" className={cn(cardSurface, 'p-4 sm:p-5')} data-admin-requisitos>
        <h2 id="requisitos-titulo" className="text-sm font-semibold text-ink">
          {texts.requisitosTitle}
        </h2>
        <p className="mt-1 text-sm text-ink-secondary" data-solo-lectura={revisa ? undefined : true}>
          {revisa ? texts.requisitosIntro : texts.soloLectura}
        </p>
        <ul className="mt-3 flex flex-col">
          {detalle.requisitos.map((r) => (
            <RequisitoFila key={r.requisito} requisito={r} texts={texts} revisar={revisar} revisa={revisa} />
          ))}
        </ul>
      </section>
      <CertificadoIngresoCard detalle={detalle} texts={texts} resultado={resultado} onDetalle={setDetalle} revisa={revisa} />
    </div>
  );
}

type Revisar = (requisito: string, accion: AccionRequisito, motivo?: string) => Promise<string | null>;
type Resultado = <T>(result: AdminResult<T>, alExito: (data: T) => void) => string | null;

interface RequisitoFilaProps {
  readonly requisito: RequisitoAdmin;
  readonly texts: AdminContratistaDetalleTexts;
  readonly revisar: Revisar;
  /** Rol SST: abre soportes y revisa. */
  readonly revisa: boolean;
}

function RequisitoFila({ requisito: r, texts, revisar, revisa }: RequisitoFilaProps) {
  const id = useId();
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
    if (result.status === 401) return window.location.assign(ingresarAdminHref(window.location.pathname));
    setError(result.status === 0 || !result.message ? texts.networkError : result.message);
  };

  const puedeAprobar = revisa && (r.estado === 'enviado' || (r.estado === 'rechazado' && r.archivos.length > 0));
  const puedeRechazar = revisa && r.estado !== 'pendiente';
  const puedeAceptar = revisa && r.estado === 'no_posee' && !r.novedadAceptada;

  return (
    <li className="flex flex-col gap-2 border-t border-line-soft py-3" data-requisito={r.requisito} data-estado={r.estado}>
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

      {r.archivos.length === 0 ? (
        r.estado !== 'no_posee' && <p className="text-xs text-ink-subtle">{texts.sinArchivos}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {r.archivos.map((a) => (
            <li key={a.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <Icon name={a.tipo === 'application/pdf' ? 'file-pdf' : 'file-text'} className="size-4 shrink-0 text-ink-subtle" />
              {a.dosis !== null && <span className="font-medium text-ink">{formatTemplate(texts.dosis, { n: a.dosis })}</span>}
              <span className="min-w-0 truncate text-ink-secondary">{a.nombre}</span>
              <span className="font-mono text-xs text-ink-subtle">
                {formatFileSize(a.bytes)} · {formatFechaHora(a.subidoAt)}
                {a.fecha ? ` · ${formatTemplate(texts.aplicada, { fecha: formatFecha(a.fecha) })}` : ''}
              </span>
              {revisa && (
                <Button variant="ghost" size="sm" icon="eye" disabled={abriendo !== null} onClick={() => void abrir(a.id)}>
                  {abriendo === a.id ? texts.abriendo : texts.ver}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      {rechazando && revisa ? (
        <div className="flex flex-col gap-2 rounded-lg border border-line p-3">
          <label htmlFor={`${id}-motivo`} className={fieldLabel}>
            {texts.motivoLabel}
          </label>
          <textarea
            id={`${id}-motivo`}
            value={motivo}
            rows={2}
            maxLength={REGLAS_CONTRATISTAS.maxMotivoRechazo}
            onChange={(e) => setMotivo(e.target.value)}
            aria-describedby={`${id}-hint`}
            className={cn(fieldControl, 'py-2')}
          />
          <p id={`${id}-hint`} className="text-xs text-ink-subtle">
            {texts.motivoHint}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" size="sm" disabled={ocupado || motivo.trim().length < 3} onClick={() => void ejecutar('rechazar', motivo)}>
              {texts.confirmarRechazo}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setRechazando(false)}>
              {texts.cancelar}
            </Button>
          </div>
        </div>
      ) : (
        (puedeAprobar || puedeRechazar || puedeAceptar) && (
          <div className="flex flex-wrap gap-2">
            {puedeAprobar && (
              <Button size="sm" icon="check" disabled={ocupado} onClick={() => void ejecutar('aprobar')}>
                {texts.aprobar}
              </Button>
            )}
            {puedeAceptar && (
              <Button size="sm" icon="check" disabled={ocupado} onClick={() => void ejecutar('aceptar-novedad')}>
                {texts.aceptarNovedad}
              </Button>
            )}
            {puedeRechazar && r.estado !== 'rechazado' && (
              <Button variant="outline" size="sm" icon="x" disabled={ocupado} onClick={() => setRechazando(true)}>
                {texts.rechazar}
              </Button>
            )}
          </div>
        )
      )}
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </li>
  );
}

interface CertificadoIngresoCardProps {
  readonly detalle: ContratistaDetalle;
  readonly texts: AdminContratistaDetalleTexts;
  readonly resultado: Resultado;
  readonly onDetalle: (detalle: ContratistaDetalle) => void;
  /** Rol SST: genera, renueva y envía (consulta solo ve el certificado y lo que falta). */
  readonly revisa: boolean;
}

function CertificadoIngresoCard({ detalle, texts, resultado, onDetalle, revisa }: CertificadoIngresoCardProps) {
  const id = useId();
  const [meses, setMeses] = useState<number>(REGLAS_CONTRATISTAS.vigenciaMesesDefecto);
  const [ocupado, setOcupado] = useState(false);
  const [correos, setCorreos] = useState('');
  const [error, setError] = useState<string | null>(null);
  const cert = detalle.certificado;

  const generar = async () => {
    if (ocupado) return;
    setOcupado(true);
    const problema = resultado(await generarCertificadoIngreso(detalle.id, meses), (data) => {
      onDetalle(data);
      toast.success(texts.toastGenerado, { id: 'certificado-ingreso' });
    });
    setOcupado(false);
    setError(problema);
  };

  const enviar = async () => {
    if (ocupado) return;
    const lista = correos
      .split(/[,;\s]+/)
      .map((c) => c.trim())
      .filter(Boolean);
    if (lista.length === 0 || lista.length > REGLAS_CONTRATISTAS.maxCorreos || lista.some((c) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c))) {
      setError(texts.correoInvalido);
      return;
    }
    setOcupado(true);
    const problema = resultado(await enviarCertificadoIngreso(detalle.id, lista), () => {
      toast.success(texts.toastEnviado, { id: 'certificado-ingreso-correo' });
      setCorreos('');
    });
    setOcupado(false);
    setError(problema);
  };

  // Generar la primera vez o renovar uno vencido / revocado: mismas exigencias (`faltantes`, calculados al día).
  const habilitado = detalle.faltantes.length === 0;
  const etiquetaGenerar = cert ? texts.renovar : texts.generar;
  const formularioGenerar = (
    <div className="flex flex-col gap-3">
      {!habilitado && (
        <div className="rounded-lg border border-line bg-surface-subtle p-3 text-sm">
          <p className="font-medium text-ink">{texts.faltan}</p>
          <ul className="mt-1 list-disc pl-5 text-ink-secondary">
            {detalle.faltantes.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      )}
      {revisa && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-vigencia`} className={fieldLabel}>
              {texts.vigenciaLabel}
            </label>
            <select
              id={`${id}-vigencia`}
              value={meses}
              onChange={(e) => setMeses(Number(e.target.value))}
              disabled={!habilitado}
              className={cn(fieldControl, 'h-11 desk:h-9')}
            >
              {VIGENCIAS.map((n) => (
                <option key={n} value={n}>
                  {formatTemplate(texts.vigenciaOpcion, { n })}
                </option>
              ))}
            </select>
          </div>
          <Button icon={habilitado ? 'badge-check' : 'lock'} disabled={!habilitado || ocupado} onClick={() => void generar()}>
            {ocupado
              ? texts.generando
              : habilitado
                ? etiquetaGenerar
                : formatTemplate(texts.generarBloqueado, { n: detalle.faltantes.length })}
          </Button>
        </div>
      )}
    </div>
  );

  let cuerpo: ReactNode;
  if (cert) {
    cuerpo = (
      <div className="flex flex-col gap-4">
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-ink-subtle">{texts.codigo}</dt>
            <dd className="font-mono text-ink">{cert.codigo}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-subtle">{texts.emitido}</dt>
            <dd className="font-mono text-ink">{formatFecha(cert.fecha)}</dd>
          </div>
          {cert.venceEl && (
            <div>
              <dt className="text-xs text-ink-subtle">{texts.vence}</dt>
              <dd className={cn('font-mono', cert.vigente ? 'text-ink' : 'text-danger')}>{formatFecha(cert.venceEl)}</dd>
            </div>
          )}
        </dl>
        {!cert.vigente && <Badge variant="danger">{cert.revocado ? texts.revocado : texts.noVigente}</Badge>}
        {!cert.vigente && revisa && (
          <div className="flex flex-col gap-3 border-t border-line-soft pt-4" data-renovar-certificado>
            <p className="text-sm text-ink-secondary">{texts.renovarTitle}</p>
            {formularioGenerar}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button href={API_ADMIN.certificadoPdf(cert.codigo)} variant="outline" icon="download" download>
            {texts.descargar}
          </Button>
          <Button href={API_ADMIN.certificadoPdf(cert.codigo, true)} variant="ghost" icon="eye" external>
            {texts.verPdf}
          </Button>
        </div>
        {revisa && (
          <div className="flex flex-col gap-2 border-t border-line-soft pt-4">
            <p className="text-sm font-medium text-ink">{texts.correoTitle}</p>
            {detalle.correoHabilitado ? (
              <>
                <label htmlFor={`${id}-correos`} className={fieldLabel}>
                  {texts.correoLabel}
                </label>
                <input
                  id={`${id}-correos`}
                  type="text"
                  inputMode="email"
                  autoComplete="off"
                  value={correos}
                  onChange={(e) => setCorreos(e.target.value)}
                  aria-describedby={`${id}-correos-hint`}
                  className={cn(fieldControl, 'h-11 desk:h-9')}
                />
                <p id={`${id}-correos-hint`} className="text-xs text-ink-subtle">
                  {texts.correoHint}
                </p>
                <div>
                  <Button icon="mail" disabled={ocupado || !cert.vigente} onClick={() => void enviar()}>
                    {ocupado ? texts.enviando : texts.enviar}
                  </Button>
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Button icon="mail" disabled>
                  {texts.enviar}
                </Button>
                <span className="text-xs text-ink-subtle" data-correo-pendiente>
                  {texts.correoPendiente}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    );
  } else {
    cuerpo = formularioGenerar;
  }

  return (
    <section aria-labelledby="certificado-ingreso-titulo" className={cn(cardSurface, 'p-4 sm:p-5')} data-certificado-ingreso>
      <h2 id="certificado-ingreso-titulo" className="text-sm font-semibold text-ink">
        {texts.certificadoTitle}
      </h2>
      {!cert && <p className="mt-1 text-sm text-ink-secondary">{texts.certificadoIntro}</p>}
      <div className="mt-3">{cuerpo}</div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
