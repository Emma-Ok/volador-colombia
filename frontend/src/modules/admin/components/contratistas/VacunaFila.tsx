import { useState } from 'react';
import type { DosisVacuna, RequisitoAdmin, RevisarDosis, VacunaContratista } from '@volador/shared';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { formatFileSize } from '@core/lib/format';
import type { AdminContratistaDetalleTexts } from '@modules/admin/domain/types';
import { formatFecha, formatFechaHora, formatTemplate } from '@modules/admin/lib/admin';
import { VARIANTE_DOSIS, VARIANTE_VACUNA, accionesDosis, textoDosis } from '@modules/admin/lib/vacunas';
import { useSoporteContratista } from '@modules/admin/services/useSoporteContratista';
import { RechazoDosisDialog } from './RechazoDosisDialog';

interface VacunaFilaProps {
  readonly requisito: RequisitoAdmin;
  readonly vacuna: VacunaContratista;
  readonly texts: AdminContratistaDetalleTexts;
  /** Rol SST: abre los carnés y ve fechas y motivos. */
  readonly revisa: boolean;
  /** Rol SST y persona activa. */
  readonly edita: boolean;
  /** `null` si salió bien; si no, el mensaje para mostrar. */
  readonly onRevisar: (archivoId: string, revision: RevisarDosis) => Promise<string | null>;
  readonly onAceptarNovedad: () => Promise<string | null>;
}

/** Una vacuna: su estado calculado y cada dosis con su carné, su estado y su propia revisión. */
export function VacunaFila({ requisito: r, vacuna, texts, revisa, edita, onRevisar, onAceptarNovedad }: VacunaFilaProps) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rechazando, setRechazando] = useState<DosisVacuna | null>(null);
  const { abriendo, abrir } = useSoporteContratista(texts, setError);
  const noPosee = r.estado === 'no_posee';

  const ejecutar = async (accion: () => Promise<string | null>) => {
    if (ocupado) return;
    setOcupado(true);
    const problema = await accion();
    setOcupado(false);
    setError(problema);
    setRechazando(null);
  };
  const revisar = (d: DosisVacuna, revision: RevisarDosis) => {
    const { archivoId } = d;
    if (archivoId) void ejecutar(() => onRevisar(archivoId, revision));
  };

  return (
    <li className="flex flex-col gap-2 border-t border-line-soft py-3" data-requisito={r.requisito} data-estado={vacuna.estado}>
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm font-medium text-ink">{texts.nombres[r.requisito]}</p>
        {noPosee ? (
          <Badge variant="warning">{texts.estados.no_posee}</Badge>
        ) : (
          <Badge variant={VARIANTE_VACUNA[vacuna.estado]}>{texts.vacunas.estados[vacuna.estado]}</Badge>
        )}
        {r.novedadAceptada && <Badge variant="success">{texts.novedadAceptada}</Badge>}
      </div>
      {noPosee && <NovedadVacuna r={r} texts={texts} puedeAceptar={edita && !ocupado} onAceptar={() => void ejecutar(onAceptarNovedad)} />}
      {!revisa && <p className="text-xs text-ink-subtle">{texts.vacunas.soloEstado}</p>}
      <ul className="flex flex-col gap-2">
        {vacuna.dosis
          .filter((d) => !noPosee || d.archivoId !== null)
          .map((d) => (
            <DosisFila
              key={d.dosis}
              dosis={d}
              archivo={r.archivos.find((a) => a.id === d.archivoId)}
              texts={texts}
              edita={edita}
              ocupado={ocupado}
              abriendo={abriendo}
              onAbrir={(id) => void abrir(id)}
              onAprobar={() => revisar(d, { estado: 'aprobada' })}
              onRechazar={() => setRechazando(d)}
            />
          ))}
      </ul>
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
      {rechazando && (
        <RechazoDosisDialog
          titulo={formatTemplate(texts.vacunas.rechazarTitulo, { n: rechazando.dosis, vacuna: texts.nombres[r.requisito] })}
          texts={texts}
          ocupado={ocupado}
          onConfirmar={(motivo) => revisar(rechazando, { estado: 'rechazada', motivo })}
          onCancelar={() => setRechazando(null)}
        />
      )}
    </li>
  );
}

interface NovedadVacunaProps {
  readonly r: RequisitoAdmin;
  readonly texts: AdminContratistaDetalleTexts;
  readonly puedeAceptar: boolean;
  readonly onAceptar: () => void;
}

function NovedadVacuna({ r, texts, puedeAceptar, onAceptar }: NovedadVacunaProps) {
  return (
    <>
      <p className="text-sm text-ink-secondary">
        {r.noPoseeMotivo ? formatTemplate(texts.novedad, { motivo: r.noPoseeMotivo }) : texts.novedadSinMotivo}
      </p>
      {puedeAceptar && !r.novedadAceptada && (
        <div>
          <Button size="sm" icon="check" onClick={onAceptar}>
            {texts.aceptarNovedad}
          </Button>
        </div>
      )}
    </>
  );
}

interface DosisFilaProps {
  readonly dosis: DosisVacuna;
  readonly archivo: RequisitoAdmin['archivos'][number] | undefined;
  readonly texts: AdminContratistaDetalleTexts;
  readonly edita: boolean;
  readonly ocupado: boolean;
  readonly abriendo: string | null;
  readonly onAbrir: (archivoId: string) => void;
  readonly onAprobar: () => void;
  readonly onRechazar: () => void;
}

function DosisFila({ dosis: d, archivo, texts, edita, ocupado, abriendo, onAbrir, onAprobar, onRechazar }: DosisFilaProps) {
  const puede = accionesDosis(d, edita);
  const nombre = formatTemplate(texts.dosis, { n: d.dosis });
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-line p-3" data-dosis={d.dosis} data-estado-dosis={d.estado}>
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm font-medium text-ink">{nombre}</p>
        <Badge variant={VARIANTE_DOSIS[d.estado]}>{textoDosis(d, texts)}</Badge>
      </div>
      {archivo && <ArchivoDosis archivo={archivo} texts={texts} abriendo={abriendo} onAbrir={onAbrir} nombre={nombre} />}
      {d.motivo && <p className="text-xs text-danger">{formatTemplate(texts.rechazoAnterior, { motivo: d.motivo })}</p>}
      {d.advertencias.map((advertencia) => (
        <p key={advertencia} className="text-xs font-medium text-warning" data-advertencia>
          {advertencia}
        </p>
      ))}
      {(puede.aprobar || puede.rechazar) && (
        <div className="flex flex-wrap gap-2">
          {puede.aprobar && (
            <Button size="sm" icon="check" disabled={ocupado} onClick={onAprobar} aria-label={`${texts.aprobar}: ${nombre}`}>
              {texts.aprobar}
            </Button>
          )}
          {puede.rechazar && (
            <Button
              variant="outline"
              size="sm"
              icon="x"
              disabled={ocupado}
              onClick={onRechazar}
              aria-label={`${texts.rechazar}: ${nombre}`}
            >
              {texts.rechazar}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

interface ArchivoDosisProps extends Pick<DosisFilaProps, 'texts' | 'abriendo' | 'onAbrir'> {
  readonly archivo: RequisitoAdmin['archivos'][number];
  readonly nombre: string;
}

function ArchivoDosis({ archivo: a, texts, abriendo, onAbrir, nombre }: ArchivoDosisProps) {
  const aplicada = a.fecha ? ` · ${formatTemplate(texts.aplicada, { fecha: formatFecha(a.fecha) })}` : '';
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <Icon name={a.tipo === 'application/pdf' ? 'file-pdf' : 'file-text'} className="size-4 shrink-0 text-ink-subtle" />
      <span className="min-w-0 truncate text-ink-secondary">{a.nombre}</span>
      <span className="font-mono text-xs text-ink-subtle">
        {formatFileSize(a.bytes)} · {formatFechaHora(a.subidoAt)}
        {aplicada}
      </span>
      <Button
        variant="ghost"
        size="sm"
        icon="eye"
        disabled={abriendo !== null}
        onClick={() => onAbrir(a.id)}
        aria-label={`${texts.ver}: ${nombre}`}
      >
        {abriendo === a.id ? texts.abriendo : texts.ver}
      </Button>
    </div>
  );
}
