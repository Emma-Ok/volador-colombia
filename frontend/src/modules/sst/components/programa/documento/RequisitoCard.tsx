import type { ArchivoRequisito, RequisitoEstado } from '@volador/shared';
import { claseRiesgoRomana, requisitoEditable, type EstadoRequisito } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Badge, type BadgeVariant } from '@core/ui/atoms/Badge';
import { cardSurface } from '@core/ui/tokens';
import type { DocumentosTexts } from '@modules/sst/domain/types';
import { fechaLocal, hoyBogota } from '@modules/sst/lib/programa';
import { formatTemplate } from '@modules/sst/services/progress';
import type { Aplicar } from '@modules/sst/services/useSubidaDocumento';
import { ArchivoFila } from './ArchivoFila';
import { NoPoseeForm } from './NoPoseeForm';
import { SubirForm } from './SubirForm';
import { VacunaDosis, variantesVacuna } from './VacunaDosis';

const badgeDe: Readonly<Record<EstadoRequisito, BadgeVariant>> = {
  pendiente: 'default',
  enviado: 'default',
  no_posee: 'warning',
  aprobado: 'success',
  rechazado: 'danger',
};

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
        <EstadoBadge estado={estado} texts={texts} />
      </header>
      {/* En una vacuna, el rechazo y la aprobación van en cada dosis. */}
      {(!estado.vacuna || estado.estado === 'no_posee') && <AvisosRequisito {...parte} />}
      {estado.vacuna ? (
        <VacunaDosis estado={estado} vacuna={estado.vacuna} texts={texts} aplicar={aplicar} />
      ) : (
        <ArchivosRequisito {...parte} />
      )}
      {editable && estado.permiteNoPosee && estado.estado !== 'no_posee' && (
        <NoPoseeForm requisito={estado.requisito} texts={texts} aplicar={aplicar} />
      )}
    </section>
  );
}

/** De una vacuna se muestra el estado calculado con sus dosis, salvo que haya declarado que no la tiene. */
function EstadoBadge({ estado: { estado, vacuna }, texts }: Pick<ParteProps, 'estado' | 'texts'>) {
  if (vacuna && estado !== 'no_posee') {
    return <Badge variant={variantesVacuna[vacuna.estado]}>{texts.vacunas.estados[vacuna.estado]}</Badge>;
  }
  return <Badge variant={badgeDe[estado]}>{texts.estados[estado]}</Badge>;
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
