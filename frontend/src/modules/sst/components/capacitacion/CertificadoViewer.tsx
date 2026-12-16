import { useEffect, useState } from 'react';
import { canEmbedPdf } from '@core/lib/device';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Cargando } from '@core/ui/atoms/Cargando';
import { EmptyPreview } from '@core/ui/molecules/EmptyPreview';
import { cardSurface } from '@core/ui/tokens';
import type { CapacitacionContent } from '@modules/sst/domain/types';

export interface CertificadoViewerProps {
  /** PDF servido `inline` (vista previa). */
  readonly previewUrl: string;
  /** Mismo PDF como descarga (`Content-Disposition: attachment; filename="certificado-<cédula>.pdf"`). */
  readonly downloadUrl: string;
  readonly texts: CapacitacionContent['certificado'];
}

/**
 * Vista previa del certificado (isla de `/sst/capacitacion/[cursoId]/certificado`) y botón "Descargar PDF".
 * iOS/Android no muestran un PDF dentro de un iframe (`canEmbedPdf`): ahí se ofrece la descarga. El estado inicial
 * es igual en SSR y en el cliente (`pending`, esqueleto del mismo tamaño) para no causar saltos.
 */
export function CertificadoViewer({ previewUrl, downloadUrl, texts }: CertificadoViewerProps) {
  const [mode, setMode] = useState<'pending' | 'embed' | 'fallback'>('pending');
  // El PDF se genera o se lee de Storage: con poca señal tarda; el giro queda encima hasta que el iframe carga.
  const [pdfListo, setPdfListo] = useState(false);

  useEffect(() => {
    const env = { userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints, pdfViewerEnabled: navigator.pdfViewerEnabled };
    setMode(canEmbedPdf(env) ? 'embed' : 'fallback');
  }, []);

  return (
    <div className="flex flex-col gap-4">
      <div>
        {/* `download` vacío: el nombre lo pone el servidor (certificado-<cédula>.pdf). */}
        <Button href={downloadUrl} download="" icon="download">
          {texts.download}
        </Button>
      </div>
      {/* A4 horizontal (√2 : 1). */}
      <div className={cn(cardSurface, 'relative aspect-[1.414/1] w-full overflow-hidden bg-surface-subtle')}>
        {mode === 'embed' && (
          <iframe src={previewUrl} title={texts.previewTitle} onLoad={() => setPdfListo(true)} className="size-full border-0 bg-surface" />
        )}
        {(mode === 'pending' || (mode === 'embed' && !pdfListo)) && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-surface-subtle">
            <Cargando tamano="lg" />
          </div>
        )}
        {mode === 'fallback' && (
          <EmptyPreview icon="file-pdf" title={texts.previewUnavailable} description={texts.previewUnavailableHint} />
        )}
      </div>
    </div>
  );
}
