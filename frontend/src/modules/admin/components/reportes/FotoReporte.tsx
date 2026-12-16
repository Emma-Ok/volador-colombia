import { useState } from 'react';
import { mensajeDeError } from '@core/api/mensajes';
import { Button } from '@core/ui/atoms/Button';
import { fieldError } from '@core/ui/tokens';
import type { AdminReportesTexts } from '@modules/admin/data/admin.reportes.data';
import { formatTemplate, ingresarAdminHref } from '@modules/admin/lib/admin';
import { reportesApi } from '@modules/admin/services/reportesApi';

export interface FotoReporteProps {
  readonly id: string;
  readonly consecutivo: string;
  readonly tieneFoto: boolean;
  readonly texts: AdminReportesTexts['detalle'];
}

/** La foto se pide al tocar "Ver foto" (enlace firmado de 60 s; cada consulta queda en la auditoría). */
export function FotoReporte({ id, consecutivo, tieneFoto, texts }: FotoReporteProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [abriendo, setAbriendo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abrir = async () => {
    setAbriendo(true);
    setError(null);
    const result = await reportesApi.enlaceFoto(id);
    setAbriendo(false);
    if (result.ok) return setUrl(result.data.url);
    if (result.status === 401) window.location.assign(ingresarAdminHref(window.location.pathname));
    setError(mensajeDeError(result, { respaldo: texts.fotoError }));
  };
  const fallar = () => {
    setUrl(null);
    setError(texts.fotoError);
  };

  return (
    <div className="flex flex-col items-start gap-2" data-reporte-foto>
      <p className="text-xs font-medium text-ink-secondary">{texts.foto}</p>
      {!tieneFoto && <p className="text-label text-ink-secondary">{texts.sinFoto}</p>}
      {url && (
        <img
          src={url}
          alt={formatTemplate(texts.fotoAlt, { consecutivo })}
          onError={fallar}
          className="max-h-[70vh] max-w-full rounded-lg border border-line object-contain"
        />
      )}
      {tieneFoto && !url && (
        <Button variant="outline" size="sm" icon="image" cargando={abriendo} onClick={() => void abrir()}>
          {abriendo ? texts.abriendoFoto : texts.verFoto}
        </Button>
      )}
      {error && (
        <p role="alert" className={fieldError}>
          {error}
        </p>
      )}
    </div>
  );
}
