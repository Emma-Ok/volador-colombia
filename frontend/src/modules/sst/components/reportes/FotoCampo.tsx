import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { TIPOS_FOTO_REPORTE } from '@volador/shared/reportes-reglas';
import { formatFileSize } from '@core/lib/format';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { fieldError, fieldHint, fieldLabel } from '@core/ui/tokens';
import type { ReporteNuevoTexts } from '@modules/sst/data/reporteNuevo.data';

export interface FotoCampoProps {
  readonly foto: File | null;
  readonly preparando: boolean;
  readonly error: string | null;
  readonly texts: ReporteNuevoTexts['form']['foto'];
  readonly onElegir: (archivo: File | null) => void;
  readonly onQuitar: () => void;
}

const ACEPTA = TIPOS_FOTO_REPORTE.join(',');

/** URL temporal para mostrar la foto elegida (se libera al cambiarla o al salir). */
function useVistaPrevia(foto: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!foto) return setUrl(null);
    const nueva = URL.createObjectURL(foto);
    setUrl(nueva);
    return () => URL.revokeObjectURL(nueva);
  }, [foto]);
  return url;
}

/**
 * Foto del riesgo. En el celular hay dos caminos: "Tomar foto" abre la cámara trasera (`capture`) y "Elegir foto" la
 * galería; en escritorio solo el segundo.
 */
export function FotoCampo({ foto, preparando, error, texts, onElegir, onQuitar }: FotoCampoProps) {
  const camara = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const previa = useVistaPrevia(foto);
  const alElegir = (e: ChangeEvent<HTMLInputElement>) => {
    onElegir(e.target.files?.[0] ?? null);
    // Permite volver a elegir el mismo archivo después de quitarlo.
    e.target.value = '';
  };
  const ocultos = { type: 'file', accept: ACEPTA, onChange: alElegir, hidden: true } as const;
  return (
    <div role="group" aria-labelledby="reporte-foto-titulo" className="flex flex-col gap-2" data-reporte-foto>
      <p id="reporte-foto-titulo" className={fieldLabel}>
        {texts.titulo}
      </p>
      <p className={fieldHint}>{texts.hint}</p>
      <input ref={camara} {...ocultos} capture="environment" data-foto-camara />
      <input ref={galeria} {...ocultos} data-foto-galeria />
      {foto && previa && (
        <figure className="flex flex-col gap-1.5">
          <img src={previa} alt={texts.alt} className="max-h-64 w-fit max-w-full rounded-lg border border-line object-contain" />
          <figcaption className="font-mono text-xs text-ink-subtle tabular-nums">{formatFileSize(foto.size)}</figcaption>
        </figure>
      )}
      {preparando && (
        <p role="status" className="flex items-center gap-2 text-label text-ink-secondary">
          <Icon name="loader" className="size-4 motion-safe:animate-spin" />
          {texts.preparando}
        </p>
      )}
      {error && (
        <p role="alert" className={fieldError}>
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" icon="camera" className="desk:hidden" onClick={() => camara.current?.click()}>
          {texts.tomar}
        </Button>
        <Button variant="outline" icon="image" onClick={() => galeria.current?.click()}>
          {foto ? texts.cambiar : texts.elegir}
        </Button>
        {foto && (
          <Button variant="ghost" icon="x" onClick={onQuitar}>
            {texts.quitar}
          </Button>
        )}
      </div>
    </div>
  );
}
