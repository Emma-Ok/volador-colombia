import { pareceCorreo } from '@volador/shared/utilidades';
import { useId, useState, type ReactNode } from 'react';
import type { ContratistaDetalle } from '@volador/shared';
import { API_ADMIN, REGLAS_CONTRATISTAS } from '@volador/shared/reglas';
import { toast } from 'sonner';
import { cn } from '@core/lib/cn';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { cardSurface, fieldControl, fieldLabel } from '@core/ui/tokens';
import type { AdminContratistaDetalleTexts } from '@modules/admin/domain/types';
import { formatFecha, formatTemplate } from '@modules/admin/lib/admin';
import { enviarCertificadoIngreso, generarCertificadoIngreso, type AdminResult } from '@modules/admin/services/adminApi';

/** `null` si salió bien; si no, el mensaje para mostrar. */
export type Resultado = <T>(result: AdminResult<T>, alExito: (data: T) => void) => string | null;

type Texts = AdminContratistaDetalleTexts;
type Certificado = NonNullable<ContratistaDetalle['certificado']>;

const VIGENCIAS = [3, 6, 12, 18, 24] as const;

/** Lista de correos escrita (separados por coma, punto y coma o espacio); `null` si no es válida. */
function correosDe(texto: string): string[] | null {
  const lista = texto
    .split(/[,;\s]+/)
    .map((c) => c.trim())
    .filter(Boolean);
  if (lista.length === 0 || lista.length > REGLAS_CONTRATISTAS.maxCorreos) return null;
  return lista.some((c) => !pareceCorreo(c)) ? null : lista;
}

interface CertificadoIngresoCardProps {
  readonly detalle: ContratistaDetalle;
  readonly texts: Texts;
  readonly resultado: Resultado;
  readonly onDetalle: (detalle: ContratistaDetalle) => void;
  /** Rol SST: genera, renueva y envía (consulta solo ve el certificado y lo que falta). */
  readonly revisa: boolean;
}

/** Certificado de ingreso: generar (o renovar uno vencido / revocado), descargar y enviar por correo. */
export function CertificadoIngresoCard({ detalle, texts, resultado, onDetalle, revisa }: CertificadoIngresoCardProps) {
  const [meses, setMeses] = useState<number>(REGLAS_CONTRATISTAS.vigenciaMesesDefecto);
  // Qué acción corre: solo ese botón muestra el spinner (los dos quedan bloqueados).
  const [enCurso, setEnCurso] = useState<'generar' | 'correo' | null>(null);
  const ocupado = enCurso !== null;
  const [correos, setCorreos] = useState('');
  const [error, setError] = useState<string | null>(null);
  const cert = detalle.certificado;

  const generar = async () => {
    if (ocupado) return;
    setEnCurso('generar');
    const problema = resultado(await generarCertificadoIngreso(detalle.id, meses), (data) => {
      onDetalle(data);
      toast.success(texts.toastGenerado, { id: 'certificado-ingreso' });
    });
    setEnCurso(null);
    setError(problema);
  };

  const enviar = async () => {
    if (ocupado) return;
    const lista = correosDe(correos);
    if (!lista) {
      setError(texts.correoInvalido);
      return;
    }
    setEnCurso('correo');
    const problema = resultado(await enviarCertificadoIngreso(detalle.id, lista), () => {
      toast.success(texts.toastEnviado, { id: 'certificado-ingreso-correo' });
      setCorreos('');
    });
    setEnCurso(null);
    setError(problema);
  };

  const formularioGenerar = (
    <FormularioGenerar
      detalle={detalle}
      texts={texts}
      revisa={revisa}
      meses={meses}
      ocupado={ocupado}
      generando={enCurso === 'generar'}
      onMeses={setMeses}
      onGenerar={() => void generar()}
    />
  );

  return (
    <section aria-labelledby="certificado-ingreso-titulo" className={cn(cardSurface, 'p-4 sm:p-5')} data-certificado-ingreso>
      <h2 id="certificado-ingreso-titulo" className="text-sm font-semibold text-ink">
        {texts.certificadoTitle}
      </h2>
      {!cert && <p className="mt-1 text-sm text-ink-secondary">{texts.certificadoIntro}</p>}
      <div className="mt-3">
        {cert ? (
          <CertificadoEmitido cert={cert} texts={texts} revisa={revisa} renovar={formularioGenerar}>
            <EnvioCorreo
              texts={texts}
              habilitado={detalle.correoHabilitado}
              vigente={cert.vigente}
              correos={correos}
              ocupado={ocupado}
              enviando={enCurso === 'correo'}
              onCorreos={setCorreos}
              onEnviar={() => void enviar()}
            />
          </CertificadoEmitido>
        ) : (
          formularioGenerar
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      )}
    </section>
  );
}

interface CertificadoEmitidoProps {
  readonly cert: Certificado;
  readonly texts: Texts;
  readonly revisa: boolean;
  /** Formulario para renovarlo si ya no está vigente. */
  readonly renovar: ReactNode;
  /** Envío por correo (solo rol SST). */
  readonly children: ReactNode;
}

/** Certificado emitido: datos, renovación si ya no está vigente, descarga y envío por correo. */
function CertificadoEmitido({ cert, texts, revisa, renovar, children: correo }: CertificadoEmitidoProps) {
  return (
    <div className="flex flex-col gap-4">
      <DatosCertificado cert={cert} texts={texts} />
      {!cert.vigente && <Badge variant="danger">{cert.revocado ? texts.revocado : texts.noVigente}</Badge>}
      {!cert.vigente && revisa && (
        <div className="flex flex-col gap-3 border-t border-line-soft pt-4" data-renovar-certificado>
          <p className="text-sm text-ink-secondary">{texts.renovarTitle}</p>
          {renovar}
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
      {revisa && correo}
    </div>
  );
}

/** Código, emisión y vencimiento (en rojo si ya no está vigente). */
function DatosCertificado({ cert, texts }: { readonly cert: Certificado; readonly texts: Texts }) {
  return (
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
  );
}

function etiquetaGenerar(ocupado: boolean, habilitado: boolean, renovar: boolean, faltan: number, texts: Texts): string {
  if (ocupado) return texts.generando;
  if (!habilitado) return formatTemplate(texts.generarBloqueado, { n: faltan });
  return renovar ? texts.renovar : texts.generar;
}

interface FormularioGenerarProps {
  readonly detalle: ContratistaDetalle;
  readonly texts: Texts;
  readonly revisa: boolean;
  readonly meses: number;
  readonly ocupado: boolean;
  /** Esta acción es la que corre (spinner en su botón). */
  readonly generando: boolean;
  readonly onMeses: (meses: number) => void;
  readonly onGenerar: () => void;
}

/** Generar la primera vez o renovar uno vencido / revocado: mismas exigencias (`faltantes`, calculados al día). */
function FormularioGenerar({ detalle, texts, revisa, meses, ocupado, generando, onMeses, onGenerar }: FormularioGenerarProps) {
  const id = useId();
  const habilitado = detalle.faltantes.length === 0;
  return (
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
              onChange={(e) => onMeses(Number(e.target.value))}
              disabled={!habilitado}
              className={cn(fieldControl, 'h-11 desk:h-9 desk:min-h-9')}
            >
              {VIGENCIAS.map((n) => (
                <option key={n} value={n}>
                  {formatTemplate(texts.vigenciaOpcion, { n })}
                </option>
              ))}
            </select>
          </div>
          <Button icon={habilitado ? 'badge-check' : 'lock'} disabled={!habilitado || ocupado} cargando={generando} onClick={onGenerar}>
            {etiquetaGenerar(generando, habilitado, detalle.certificado !== null, detalle.faltantes.length, texts)}
          </Button>
        </div>
      )}
    </div>
  );
}

interface EnvioCorreoProps {
  readonly texts: Texts;
  /** Resend configurado; si no, "Correo pendiente de configurar". */
  readonly habilitado: boolean;
  readonly vigente: boolean;
  readonly correos: string;
  readonly ocupado: boolean;
  /** El envío es la acción que corre (spinner en su botón). */
  readonly enviando: boolean;
  readonly onCorreos: (correos: string) => void;
  readonly onEnviar: () => void;
}

/** Envío del certificado por correo (o el aviso de que el correo está pendiente de configurar). */
function EnvioCorreo({ texts, habilitado, vigente, correos, ocupado, enviando, onCorreos, onEnviar }: EnvioCorreoProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2 border-t border-line-soft pt-4">
      <p className="text-sm font-medium text-ink">{texts.correoTitle}</p>
      {habilitado ? (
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
            onChange={(e) => onCorreos(e.target.value)}
            aria-describedby={`${id}-correos-hint`}
            className={cn(fieldControl, 'h-11 desk:h-9 desk:min-h-9')}
          />
          <p id={`${id}-correos-hint`} className="text-xs text-ink-subtle">
            {texts.correoHint}
          </p>
          <div>
            <Button icon="mail" disabled={ocupado || !vigente} cargando={enviando} onClick={onEnviar}>
              {enviando ? texts.enviando : texts.enviar}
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
  );
}
