import type { ArchivoRequisito } from '@volador/shared';
import { API_CONTRATISTAS } from '@volador/shared/reglas';
import { formatFileSize } from '@core/lib/format';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import type { DocumentosTexts } from '@modules/sst/domain/types';
import { fechaCorta } from '@modules/sst/lib/programa';

interface ArchivoFilaProps {
  readonly archivo: ArchivoRequisito;
  readonly texts: DocumentosTexts;
  readonly detalle: string | null;
}

/** Soporte enviado: nombre, tamaño, fecha de carga y "Ver". */
export function ArchivoFila({ archivo, texts, detalle }: ArchivoFilaProps) {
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
