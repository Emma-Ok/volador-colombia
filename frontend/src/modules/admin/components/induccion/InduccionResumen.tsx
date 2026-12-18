import { useEffect, useState } from 'react';
import type { ResumenInduccion } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { cardSurface } from '@core/ui/tokens';
import { obtener } from '@core/api/cliente';
import { adminInduccionContent } from '@modules/admin/data/admin.induccion.data';

const t = adminInduccionContent.resumen;
const esResumen = (v: unknown): v is ResumenInduccion =>
  typeof v === 'object' && v !== null && typeof (v as Record<string, unknown>)['asignadas'] === 'number';

function Cifra({ etiqueta, valor, nombre }: { readonly etiqueta: string; readonly valor: number; readonly nombre: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-ink-subtle">{etiqueta}</dt>
      <dd className="text-2xl font-semibold tabular-nums text-ink" data-induccion-cifra={nombre}>
        {valor}
      </dd>
    </div>
  );
}

/** Indicador aparte de la inducción de trabajadores y contratistas (no se mezcla con v3 ni con contratistas). */
function InduccionResumenIsla({ incluirPrueba = false }: { readonly incluirPrueba?: boolean }) {
  const [r, setR] = useState<ResumenInduccion | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const url = `/api/admin/induccion/resumen${incluirPrueba ? '?incluirPrueba=1' : ''}`;
    void obtener(url, esResumen).then((x) => (x.ok ? setR(x.data) : setError(true)));
  }, [incluirPrueba]);
  return (
    <section aria-labelledby="resumen-induccion" className={cn(cardSurface, 'flex flex-col gap-3 p-4 sm:p-5')} data-resumen-induccion>
      <h2 id="resumen-induccion" className="text-sm font-semibold text-ink">
        {t.title}
      </h2>
      {error && <p className="text-sm text-danger">{t.error}</p>}
      {!r && !error && <p className="text-sm text-ink-secondary">{t.cargando}</p>}
      {r && !r.publicada && <p className="text-sm text-ink-secondary">{t.sinPublicar}</p>}
      {r?.publicada && (
        <>
          <dl className="grid grid-cols-3 gap-3">
            <Cifra etiqueta={t.asignadas} valor={r.asignadas} nombre="asignadas" />
            <Cifra etiqueta={t.completadas} valor={r.completadas} nombre="completadas" />
            <Cifra etiqueta={t.pendientes} valor={r.pendientes} nombre="pendientes" />
          </dl>
          <Button
            href={`/admin?induccion=pendiente&tab=personas${incluirPrueba ? '&incluirPrueba=1' : ''}`}
            variant="outline"
            size="sm"
            className="self-start"
          >
            {t.verPendientes}
          </Button>
        </>
      )}
    </section>
  );
}

export const InduccionResumen = conLimiteDeError(InduccionResumenIsla, 'InduccionResumen');
