import { useState } from 'react';
import type { ArchivoRequisito, RequisitoEstado } from '@volador/shared';
import { API_CONTRATISTAS, claseRiesgoRomana, requisitoEditable, type EstadoRequisito } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { formatFileSize } from '@core/lib/format';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { cardSurface } from '@core/ui/tokens';
import type { DocumentosTexts } from '@modules/sst/domain/types';
import { fechaCorta, hoyBogota } from '@modules/sst/lib/programa';
import { formatTemplate } from '@modules/sst/services/progress';
import type { Aplicar } from '@modules/sst/services/useSubidaDocumento';
import { NoPoseeForm } from './NoPoseeForm';
import { SubirForm } from './SubirForm';

const badgeDe: Readonly<Record<EstadoRequisito, 'default' | 'success' | 'warning' | 'danger'>> = {
  pendiente: 'default',
  enviado: 'default',
  no_posee: 'warning',
  aprobado: 'success',
  rechazado: 'danger',
};

/** `aaaa-mm-dd` → `dd/mm/aaaa` (sin pasar por zonas horarias). */
const fechaLocal = (fecha: string) => fecha.split('-').reverse().join('/');

interface RequisitoCardProps {
  readonly estado: RequisitoEstado;
  /** Nombre del requisito (solo cuando la actividad agrupa varios: las vacunas). */
  readonly titulo: string | null;
  readonly texts: DocumentosTexts;
  readonly aplicar: Aplicar;
}

interface ParteProps {
  readonly estado: RequisitoEstado;
  readonly texts: DocumentosTexts;
  readonly aplicar: Aplicar;
  readonly editable: boolean;
}

export function RequisitoCard({ estado, titulo, texts, aplicar }: RequisitoCardProps) {
  // Aprobado y vigente: solo lectura. Aprobado pero vencido (seguridad social): se renueva con un soporte nuevo.
  const editable = requisitoEditable(estado.estado, estado.fechaVigencia, hoyBogota());
  const parte = { estado, texts, aplicar, editable };
  return (
    <section className={cn(cardSurface, 'flex min-w-0 flex-col gap-4 p-4 sm:p-5')} data-requisito={estado.requisito}>
      <header className="flex flex-wrap items-center gap-2">
        {titulo && <h2 className="mr-auto text-base font-semibold text-ink">{titulo}</h2>}
        <Badge variant={badgeDe[estado.estado]}>{texts.estados[estado.estado]}</Badge>
        {estado.estadoVacuna && <Badge>{texts.estadosVacuna[estado.estadoVacuna]}</Badge>}
      </header>
      <AvisosRequisito {...parte} />
      {estado.dosisRequeridas !== null ? <DosisLista {...parte} total={estado.dosisRequeridas} /> : <ArchivosRequisito {...parte} />}
      {editable && estado.permiteNoPosee && estado.estado !== 'no_posee' && (
        <NoPoseeForm requisito={estado.requisito} texts={texts} aplicar={aplicar} />
      )}
    </section>
  );
}

/** Rechazo con su motivo, aprobado (vigente o vencido), novedad registrada y vigencia. */
function AvisosRequisito({ estado, texts, editable }: ParteProps) {
  const vencido = estado.estado === 'aprobado' && editable;
  return (
    <>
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
    </>
  );
}

/** Esquema de vacunación: cada dosis con su soporte (o el formulario para subirlo). */
function DosisLista({ estado, texts, aplicar, editable, total }: ParteProps & { readonly total: number }) {
  return (
    <ol className="flex flex-col gap-3">
      {Array.from({ length: total }, (_, i) => i + 1).map((n) => (
        <li key={n} className="flex flex-col gap-2 rounded-lg border border-line p-3">
          <p className="text-sm font-medium text-ink">{formatTemplate(texts.dosisTitulo, { n, total })}</p>
          <Dosis
            archivo={estado.archivos.find((a) => a.dosis === n)}
            n={n}
            estado={estado}
            texts={texts}
            aplicar={aplicar}
            editable={editable}
          />
        </li>
      ))}
    </ol>
  );
}

function Dosis({
  archivo,
  n,
  estado,
  texts,
  aplicar,
  editable,
}: ParteProps & { readonly archivo: ArchivoRequisito | undefined; readonly n: number }) {
  if (!archivo) return editable ? <SubirForm requisito={estado.requisito} dosis={n} texts={texts} aplicar={aplicar} /> : null;
  const detalle = archivo.fecha ? formatTemplate(texts.dosisConSoporte, { fecha: fechaLocal(archivo.fecha) }) : null;
  return (
    <>
      <ArchivoFila archivo={archivo} texts={texts} detalle={detalle} />
      {/* Rechazada (carné ilegible) o en revisión: la dosis se puede reemplazar mientras sea editable. */}
      {editable && <ReemplazarDosis requisito={estado.requisito} dosis={n} texts={texts} aplicar={aplicar} />}
    </>
  );
}

/** Certificado de ARL: "Clase de riesgo III · expedido el …". */
function detalleArl({ arl }: ArchivoRequisito, texts: DocumentosTexts): string | null {
  if (!arl) return null;
  return formatTemplate(texts.datos.claseEnviada, { clase: claseRiesgoRomana(arl.claseRiesgo), fecha: fechaLocal(arl.fechaExpedicion) });
}

/** Requisito de un solo soporte: los archivos enviados y el formulario. */
function ArchivosRequisito({ estado, texts, aplicar, editable }: ParteProps) {
  return (
    <>
      {estado.archivos.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium tracking-wide text-ink-subtle uppercase">{texts.archivosTitulo}</p>
          <ul className="flex flex-col gap-2">
            {estado.archivos.map((a) => (
              <li key={a.id}>
                <ArchivoFila archivo={a} texts={texts} detalle={detalleArl(a, texts)} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {editable && <SubirForm requisito={estado.requisito} dosis={null} texts={texts} aplicar={aplicar} />}
    </>
  );
}

function ArchivoFila({
  archivo,
  texts,
  detalle,
}: {
  readonly archivo: ArchivoRequisito;
  readonly texts: DocumentosTexts;
  readonly detalle: string | null;
}) {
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
function ReemplazarDosis({
  requisito,
  dosis,
  texts,
  aplicar,
}: {
  readonly requisito: RequisitoEstado['requisito'];
  readonly dosis: number;
  readonly texts: DocumentosTexts;
  readonly aplicar: Aplicar;
}) {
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
