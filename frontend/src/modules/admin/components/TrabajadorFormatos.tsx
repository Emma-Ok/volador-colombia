import { useState } from 'react';
import type { FormatoAdmin } from '@volador/shared';
import type { RolAdmin } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { cardSurface } from '@core/ui/tokens';
import type { AdminDetalleTexts } from '@modules/admin/domain/types';
import { formatFechaHora, formatTemplate, ingresarAdminHref } from '@modules/admin/lib/admin';
import { enlaceFormato } from '@modules/admin/services/adminApi';
import { mensajeDeError } from '@core/api/mensajes';
import { conLimiteDeError } from '@core/ui/LimiteDeError';

export interface TrabajadorFormatosProps {
  readonly trabajadorId: string;
  readonly formatos: readonly FormatoAdmin[];
  readonly rol: RolAdmin;
  readonly texts: AdminDetalleTexts['formatos'];
  readonly networkError: string;
}

/** "Enviado el …" con la huella y el tipo de firma, o "Pendiente". */
function LineaEnvio({ f, texts }: { readonly f: FormatoAdmin; readonly texts: AdminDetalleTexts['formatos'] }) {
  if (!f.enviadoAt) return <p className="text-xs font-medium text-warning">{texts.pendiente}</p>;
  return (
    <p className="text-xs text-ink-secondary">
      {formatTemplate(texts.enviado, { fecha: formatFechaHora(f.enviadoAt) })}
      {f.hash && (
        <span className="ml-2 font-mono text-ink-subtle" title={f.hash}>
          {texts.hash} {f.hash.slice(0, 12)}…
        </span>
      )}
      {f.firmaTipo && <span className="ml-2 text-ink-subtle">· {f.firmaTipo === 'escrita' ? texts.firmaEscrita : texts.firmaTrazada}</span>}
    </p>
  );
}

/**
 * Formatos digitales del trabajador (enviados o pendientes). "Descargar PDF" pide al backend un enlace firmado de
 * 60 s (la consulta queda en la auditoría) y lo abre; los formatos con datos de salud solo los abre el rol SST.
 */
function TrabajadorFormatosIsla({ trabajadorId, formatos, rol, texts, networkError }: TrabajadorFormatosProps) {
  const [cargando, setCargando] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const descargar = async (formatoId: string) => {
    if (cargando) return;
    setCargando(formatoId);
    setError(null);
    const result = await enlaceFormato(trabajadorId, formatoId);
    setCargando(null);
    if (result.ok) return window.location.assign(result.data.url);
    if (result.status === 401) return window.location.assign(ingresarAdminHref(window.location.pathname));
    setError(mensajeDeError(result, { respaldo: networkError }));
  };

  return (
    <section aria-labelledby="formatos-titulo" className={cn(cardSurface, 'p-4 sm:p-5')} data-admin-formatos>
      <h2 id="formatos-titulo" className="text-sm font-semibold text-ink">
        {texts.title}
      </h2>
      <p className="mt-1 text-sm text-ink-secondary">{texts.intro}</p>
      <ul className="mt-3 flex flex-col">
        {formatos.map((f) => {
          const restringido = f.sensible && rol !== 'sst';
          return (
            <li
              key={f.formatoId}
              className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft py-3"
              data-formato={f.codigo}
            >
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="mono">{f.codigo}</Badge>
                  {f.sensible && (
                    <Badge variant="warning">
                      <Icon name="lock" className="size-3" />
                      {texts.sensible}
                    </Badge>
                  )}
                </div>
                <p className="text-sm text-pretty text-ink">{f.titulo}</p>
                <LineaEnvio f={f} texts={texts} />
                {f.enviadoAt && restringido && <p className="text-xs text-ink-subtle">{texts.soloSst}</p>}
              </div>
              {f.enviadoAt && !restringido && (
                <Button
                  variant="outline"
                  size="sm"
                  icon="download"
                  disabled={cargando !== null && cargando !== f.formatoId}
                  cargando={cargando === f.formatoId}
                  onClick={() => void descargar(f.formatoId)}
                >
                  {cargando === f.formatoId ? texts.descargando : texts.descargar}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      )}
    </section>
  );
}

export const TrabajadorFormatos = conLimiteDeError(TrabajadorFormatosIsla, 'TrabajadorFormatos');
