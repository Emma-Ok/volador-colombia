import { useEffect, useId, useRef, useState, type ReactNode, type SubmitEvent } from 'react';
import type { ActividadDocumento, ArchivoRequisito, DocumentosContratista, RequisitoEstado } from '@volador/shared';
import {
  API_CONTRATISTAS,
  REGLAS_DOCUMENTOS,
  requisitoEditable,
  requisitosDeActividad,
  type EstadoRequisito,
  type RequisitoContratista,
} from '@volador/shared/reglas';
import { toast } from 'sonner';
import { cn } from '@core/lib/cn';
import { formatFileSize } from '@core/lib/format';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { DateSelects } from '@core/ui/molecules/DateSelects';
import { Progress } from '@core/ui/primitives/progress';
import { cardSurface, fieldControl, fieldHint, fieldLabel, progressFill, progressTrack } from '@core/ui/tokens';
import type { DocumentosTexts } from '@modules/sst/domain/types';
import { reducirFoto } from '@modules/sst/lib/comprimirImagen';
import { fechaCorta, hoyBogota } from '@modules/sst/lib/programa';
import { useTrabajoEnCurso } from '@modules/sst/lib/trabajoEnCurso';
import { noPoseeDocumento, nuevaClaveSubida, subirDocumento, type ApiResult } from '@modules/sst/services/capacitacionApi';
import { formatTemplate } from '@modules/sst/services/progress';

export interface DocumentoPanelProps {
  readonly actividad: ActividadDocumento;
  /** Estado al cargar la página (SSR); `undefined` si no se pudo cargar. */
  readonly documentos: DocumentosContratista | undefined;
  readonly texts: DocumentosTexts;
  readonly loginHref: string;
  /** Tras subir o declarar una novedad: el servidor recalcula el programa. */
  readonly onCambio: () => void;
  readonly accion?: ReactNode;
}

const badgeDe: Readonly<Record<EstadoRequisito, 'default' | 'success' | 'warning' | 'danger'>> = {
  pendiente: 'default',
  enviado: 'default',
  no_posee: 'warning',
  aprobado: 'success',
  rechazado: 'danger',
};

/** `aaaa-mm-dd` → `dd/mm/aaaa` (sin pasar por zonas horarias). */
const fechaLocal = (fecha: string) => fecha.split('-').reverse().join('/');

/**
 * Documento del contratista (0013): adjunta el soporte (o cada dosis, en el esquema de vacunación) o declara "No
 * poseo este documento". El estado lo decide el servidor; el panel lo pinta y se actualiza con cada respuesta.
 */
export function DocumentoPanel({ actividad, documentos, texts, loginHref, onCambio, accion }: DocumentoPanelProps) {
  const [docs, setDocs] = useState(documentos);
  const requisitos = requisitosDeActividad(actividad.config);
  const varios = requisitos.length > 1;

  const aplicar = (result: ApiResult<DocumentosContratista>, exito: string): string | null => {
    if (result.ok) {
      setDocs(result.data);
      toast.success(exito, { id: `documento-${actividad.id}` });
      onCambio();
      return null;
    }
    if (result.status === 401) window.location.assign(loginHref);
    return result.status === 0 || !result.message ? texts.errorRed : result.message;
  };

  if (!docs) {
    return <p className="text-sm text-danger">{texts.sinDatos}</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      {requisitos.map((r) => {
        const estado = docs.requisitos.find((x) => x.requisito === r);
        return estado ? (
          <RequisitoCard key={r} estado={estado} titulo={varios ? texts.nombres[r] : null} texts={texts} aplicar={aplicar} />
        ) : null;
      })}
      {accion && <div className="flex flex-wrap items-center gap-2">{accion}</div>}
    </div>
  );
}

type Aplicar = (result: ApiResult<DocumentosContratista>, exito: string) => string | null;

interface RequisitoCardProps {
  readonly estado: RequisitoEstado;
  /** Nombre del requisito (solo cuando la actividad agrupa varios: las vacunas). */
  readonly titulo: string | null;
  readonly texts: DocumentosTexts;
  readonly aplicar: Aplicar;
}

function RequisitoCard({ estado, titulo, texts, aplicar }: RequisitoCardProps) {
  const { requisito, dosisRequeridas } = estado;
  // Aprobado y vigente: solo lectura. Aprobado pero vencido (seguridad social): se renueva con un soporte nuevo.
  const editable = requisitoEditable(estado.estado, estado.fechaVigencia, hoyBogota());
  const vencido = estado.estado === 'aprobado' && editable;
  return (
    <section className={cn(cardSurface, 'flex min-w-0 flex-col gap-4 p-4 sm:p-5')} data-requisito={requisito}>
      <header className="flex flex-wrap items-center gap-2">
        {titulo && <h2 className="mr-auto text-base font-semibold text-ink">{titulo}</h2>}
        <Badge variant={badgeDe[estado.estado]}>{texts.estados[estado.estado]}</Badge>
        {estado.estadoVacuna && <Badge>{texts.estadosVacuna[estado.estadoVacuna]}</Badge>}
      </header>

      {estado.estado === 'rechazado' && (
        <div className="rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-ink" role="status">
          <p className="font-medium">{texts.rechazadoTitulo}</p>
          {estado.rechazoMotivo && <p className="mt-1 text-ink-secondary">{estado.rechazoMotivo}</p>}
        </div>
      )}
      {estado.estado === 'aprobado' && !vencido && <p className="text-sm text-ink-secondary">{texts.aprobadoMensaje}</p>}
      {vencido && (
        <div className="rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-ink" role="status">
          <p className="font-medium">{texts.aprobadoVencido}</p>
        </div>
      )}
      {estado.estado === 'no_posee' && (
        <div className="rounded-lg border border-line bg-surface-subtle p-3 text-sm text-ink-secondary" role="status">
          <p>{texts.noPoseeRegistrada}</p>
          {estado.noPoseeMotivo && <p className="mt-1 text-ink">«{estado.noPoseeMotivo}»</p>}
          {estado.novedadAceptada && <p className="mt-1 font-medium text-ink">{texts.novedadAceptada}</p>}
        </div>
      )}
      {estado.fechaVigencia && (
        <p className="text-sm text-ink-secondary">{formatTemplate(texts.vigente, { fecha: fechaLocal(estado.fechaVigencia) })}</p>
      )}

      {dosisRequeridas !== null ? (
        <ol className="flex flex-col gap-3">
          {Array.from({ length: dosisRequeridas }, (_, i) => i + 1).map((n) => {
            const archivo = estado.archivos.find((a) => a.dosis === n);
            return (
              <li key={n} className="flex flex-col gap-2 rounded-lg border border-line p-3">
                <p className="text-sm font-medium text-ink">{formatTemplate(texts.dosisTitulo, { n, total: dosisRequeridas })}</p>
                {archivo ? (
                  <>
                    <ArchivoFila archivo={archivo} texts={texts} detalle={archivo.fecha ? formatTemplate(texts.dosisConSoporte, { fecha: fechaLocal(archivo.fecha) }) : null} />
                    {/* Rechazada (carné ilegible) o en revisión: la dosis se puede reemplazar mientras sea editable. */}
                    {editable && <ReemplazarDosis requisito={requisito} dosis={n} texts={texts} aplicar={aplicar} />}
                  </>
                ) : (
                  editable && <SubirForm requisito={requisito} dosis={n} texts={texts} aplicar={aplicar} />
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <>
          {estado.archivos.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-xs font-medium tracking-wide text-ink-subtle uppercase">{texts.archivosTitulo}</p>
              <ul className="flex flex-col gap-2">
                {estado.archivos.map((a) => (
                  <li key={a.id}>
                    <ArchivoFila archivo={a} texts={texts} detalle={null} />
                  </li>
                ))}
              </ul>
            </div>
          )}
          {editable && <SubirForm requisito={requisito} dosis={null} texts={texts} aplicar={aplicar} />}
        </>
      )}

      {editable && estado.permiteNoPosee && estado.estado !== 'no_posee' && <NoPoseeForm requisito={requisito} texts={texts} aplicar={aplicar} />}
    </section>
  );
}

function ArchivoFila({ archivo, texts, detalle }: { readonly archivo: ArchivoRequisito; readonly texts: DocumentosTexts; readonly detalle: string | null }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <Icon name={archivo.tipo === 'application/pdf' ? 'file-pdf' : 'file-text'} className="size-4 shrink-0 text-ink-subtle" />
      <span className="min-w-0 truncate text-ink">{archivo.nombre}</span>
      <span className="font-mono text-xs text-ink-subtle">
        {formatFileSize(archivo.bytes)} · {fechaCorta(archivo.subidoAt)}
      </span>
      {detalle && <span className="text-xs text-ink-secondary">{detalle}</span>}
      <Button href={API_CONTRATISTAS.archivo(archivo.id)} external variant="ghost" size="sm" icon="eye">
        {texts.verArchivo}
      </Button>
    </div>
  );
}

/** Dosis que ya tiene soporte: "Reemplazar" abre el formulario de subida (el archivo nuevo es el que cuenta). */
function ReemplazarDosis({ requisito, dosis, texts, aplicar }: Omit<SubirFormProps, 'onEnviado'> & { readonly dosis: number }) {
  const [abierto, setAbierto] = useState(false);
  if (!abierto) {
    return (
      <div>
        <Button variant="outline" size="sm" icon="upload" onClick={() => setAbierto(true)}>
          {texts.reemplazar}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3">
      <SubirForm requisito={requisito} dosis={dosis} texts={texts} aplicar={aplicar} onEnviado={() => setAbierto(false)} />
      <div>
        <Button variant="ghost" size="sm" onClick={() => setAbierto(false)}>
          {texts.cancelar}
        </Button>
      </div>
    </div>
  );
}

interface SubirFormProps {
  readonly requisito: RequisitoContratista;
  /** Vacunas: número de dosis (pide la fecha de aplicación). */
  readonly dosis: number | null;
  readonly texts: DocumentosTexts;
  readonly aplicar: Aplicar;
  /** Tras un envío aceptado (cierra el reemplazo). */
  readonly onEnviado?: () => void;
}

function SubirForm({ requisito, dosis, texts, aplicar, onEnviado }: SubirFormProps) {
  const id = useId();
  const [archivo, setArchivo] = useState<File | null>(null);
  /** Tamaño original cuando la foto se redujo antes de subirla (para mostrar el ahorro). */
  const [original, setOriginal] = useState<number | null>(null);
  const [preparando, setPreparando] = useState(false);
  const [fecha, setFecha] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [progreso, setProgreso] = useState(0);
  /** Tras un fallo de red o de tiempo, el botón dice "Reintentar" (el archivo sigue elegido). */
  const [reintentable, setReintentable] = useState(false);
  const cancelarRef = useRef<AbortController | null>(null);
  const eleccion = useRef(0);
  /**
   * Clave de idempotencia de esta subida: nueva al elegir otro archivo o cambiar la fecha, y la misma en cada
   * reintento (si el servidor ya lo guardó y la respuesta se perdió, no queda duplicado).
   */
  const claveRef = useRef<string | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const pideVigencia = requisito === 'seguridad_social';
  const pideFecha = dosis !== null || pideVigencia;
  const anio = new Date().getFullYear();
  useTrabajoEnCurso(archivo !== null || preparando || enviando);

  // Al salir de la página a mitad de una subida, se corta (no queda una petición huérfana).
  useEffect(() => () => cancelarRef.current?.abort(), []);

  const elegir = async (elegido: File | null) => {
    const turno = ++eleccion.current;
    claveRef.current = null;
    setError(null);
    setAviso(null);
    setReintentable(false);
    setOriginal(null);
    if (!elegido) {
      setArchivo(null);
      return;
    }
    setArchivo(elegido);
    setPreparando(true);
    const listo = await reducirFoto(elegido);
    if (turno !== eleccion.current) return; // eligió otro mientras tanto
    setPreparando(false);
    setArchivo(listo);
    if (listo !== elegido) setOriginal(elegido.size);
  };

  const onSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (enviando || preparando) return;
    // Validación previa (el servidor decide igual: tipo por los primeros bytes y tamaño).
    const problema = !archivo
      ? texts.faltaArchivo
      : archivo.size > REGLAS_DOCUMENTOS.maxBytes
        ? texts.archivoGrande
        : !(REGLAS_DOCUMENTOS.tipos as readonly string[]).includes(archivo.type)
          ? texts.archivoTipo
          : pideFecha && fecha === ''
            ? texts.faltaFecha
            : null;
    setError(problema);
    setAviso(null);
    if (problema || !archivo) return;
    const controlador = new AbortController();
    cancelarRef.current = controlador;
    claveRef.current ??= nuevaClaveSubida();
    setEnviando(true);
    setProgreso(0);
    const result = await subirDocumento(
      requisito,
      archivo,
      dosis !== null ? { dosis, fecha } : pideVigencia ? { vigencia: fecha } : {},
      { onProgreso: setProgreso, signal: controlador.signal, clave: claveRef.current },
    );
    cancelarRef.current = null;
    setEnviando(false);
    if (!result.ok && result.code === 'cancelado') {
      setAviso(texts.subidaCancelada);
      return;
    }
    if (!result.ok && result.code === 'tiempo_agotado') {
      setReintentable(true);
      setError(texts.errorTiempo);
      return;
    }
    const fallo = aplicar(result, texts.toastSubido);
    setReintentable(fallo !== null && !result.ok && result.status === 0);
    setError(fallo);
    if (fallo === null) {
      // Enviado: el formulario queda limpio (el input de archivo también) para otro soporte.
      claveRef.current = null;
      formRef.current?.reset();
      setArchivo(null);
      setOriginal(null);
      setFecha('');
      onEnviado?.();
    }
  };

  const errorId = `${id}-error`;
  const porcentaje = Math.round(progreso * 100);
  return (
    <form ref={formRef} onSubmit={(e) => void onSubmit(e)} noValidate className="flex flex-col gap-3" aria-busy={enviando || preparando}>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-archivo`} className={fieldLabel}>
          {texts.elegirArchivo}
        </label>
        <input
          id={`${id}-archivo`}
          type="file"
          accept={REGLAS_DOCUMENTOS.tipos.join(',')}
          disabled={enviando}
          onChange={(e) => void elegir(e.target.files?.[0] ?? null)}
          aria-describedby={`${id}-ayuda${error ? ` ${errorId}` : ''}`}
          className={cn(
            fieldControl,
            'h-auto min-h-11 py-2 text-sm file:mr-3 file:min-h-9 file:rounded-md file:border-0 file:bg-surface-subtle file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-ink',
          )}
        />
        <p id={`${id}-ayuda`} className={fieldHint}>
          {texts.ayudaArchivo}
        </p>
        {preparando && (
          <p className="flex items-center gap-2 text-sm text-ink-secondary" role="status">
            <Icon name="loader" className="size-4 motion-safe:animate-spin" />
            {texts.preparandoFoto}
          </p>
        )}
        {!preparando && archivo && original !== null && (
          <p className="text-sm text-ink-secondary" role="status">
            {formatTemplate(texts.fotoReducida, { antes: formatFileSize(original), despues: formatFileSize(archivo.size) })}
          </p>
        )}
      </div>
      {pideFecha && (
        <DateSelects
          legend={pideVigencia ? texts.vigenciaLegend : texts.dosisFechaLegend}
          value={fecha}
          onChange={(v) => {
            setFecha(v);
            setError(null);
            claveRef.current = null;
          }}
          maxYear={pideVigencia ? anio + 5 : anio}
          minYear={pideVigencia ? anio : anio - 90}
          {...(pideVigencia ? { hint: texts.vigenciaHint } : {})}
          name={`${id}-fecha`}
        />
      )}
      {enviando && (
        <div className="flex flex-col gap-1.5" role="status">
          <p className="font-mono text-sm text-ink tabular-nums">{formatTemplate(texts.subiendoProgreso, { porcentaje })}</p>
          <Progress value={porcentaje} aria-label={texts.subiendo} className={cn(progressTrack, progressFill)} />
        </div>
      )}
      {error && (
        <p id={errorId} className="text-sm font-medium text-danger" role="alert">
          {error}
        </p>
      )}
      {aviso && (
        <p className="text-sm text-ink-secondary" role="status">
          {aviso}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" icon={reintentable ? 'refresh' : 'upload'} disabled={enviando || preparando}>
          {enviando ? texts.subiendo : reintentable ? texts.reintentar : texts.subir}
        </Button>
        {enviando && (
          <Button variant="outline" icon="x" onClick={() => cancelarRef.current?.abort()}>
            {texts.cancelarSubida}
          </Button>
        )}
      </div>
    </form>
  );
}

function NoPoseeForm({ requisito, texts, aplicar }: { readonly requisito: RequisitoContratista; readonly texts: DocumentosTexts; readonly aplicar: Aplicar }) {
  const id = useId();
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  useTrabajoEnCurso(abierto && (motivo.trim() !== '' || enviando));

  if (!abierto) {
    return (
      <div>
        <Button variant="ghost" size="sm" icon="ban" onClick={() => setAbierto(true)}>
          {texts.noPosee}
        </Button>
      </div>
    );
  }
  const confirmar = async () => {
    if (enviando) return;
    setEnviando(true);
    const result = await noPoseeDocumento(requisito, motivo);
    setEnviando(false);
    const problema = aplicar(result, texts.toastNoPosee);
    setError(problema);
    if (!problema) setAbierto(false);
  };
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-line p-3">
      <label htmlFor={`${id}-motivo`} className={fieldLabel}>
        {texts.noPoseeMotivo}
      </label>
      <textarea
        id={`${id}-motivo`}
        value={motivo}
        maxLength={REGLAS_DOCUMENTOS.maxMotivo}
        rows={3}
        disabled={enviando}
        onChange={(e) => setMotivo(e.target.value)}
        aria-describedby={`${id}-hint`}
        className={cn(fieldControl, 'py-2')}
      />
      <p id={`${id}-hint`} className={fieldHint}>
        {texts.noPoseeMotivoHint}
      </p>
      {error && (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" icon={enviando ? 'loader' : 'ban'} disabled={enviando} onClick={() => void confirmar()}>
          {texts.noPoseeConfirmar}
        </Button>
        <Button variant="ghost" disabled={enviando} onClick={() => setAbierto(false)}>
          {texts.cancelar}
        </Button>
      </div>
    </div>
  );
}
