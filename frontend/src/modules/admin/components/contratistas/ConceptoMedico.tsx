import { useState } from 'react';
import type { ConceptoMedico as Concepto } from '@volador/shared';
import { NOMBRES_CONCEPTO, NOMBRES_TIPO_EXAMEN, conceptoRestringe } from '@volador/shared/reglas';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import type { AdminContratistaDetalleTexts } from '@modules/admin/domain/types';
import { formatFecha, formatFechaHora, formatTemplate } from '@modules/admin/lib/admin';
import { type AdminResult, conceptoMedico } from '@modules/admin/services/adminApi';

interface ConceptoMedicoProps {
  readonly archivoId: string;
  readonly texts: AdminContratistaDetalleTexts;
  readonly problemaDe: (result: Extract<AdminResult<Concepto>, { readonly ok: false }>) => string;
}

/** Dato de salud: no viene con la ficha. Cada "Ver concepto" lo pide al servidor y queda en la auditoría. */
export function ConceptoMedico({ archivoId, texts, problemaDe }: ConceptoMedicoProps) {
  const [concepto, setConcepto] = useState<Concepto | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ver = async () => {
    if (cargando) return;
    setCargando(true);
    const result = await conceptoMedico(archivoId);
    setCargando(false);
    setError(result.ok ? null : problemaDe(result));
    if (result.ok) setConcepto(result.data);
  };

  if (!concepto) {
    return (
      <>
        <Button variant="outline" size="sm" disabled={cargando} onClick={() => void ver()}>
          {cargando ? texts.abriendo : texts.verConcepto}
        </Button>
        {error && (
          <p role="alert" className="w-full text-xs text-danger">
            {error}
          </p>
        )}
      </>
    );
  }
  const restringe = conceptoRestringe(concepto.concepto);
  return (
    <div className="flex w-full flex-col gap-1.5 rounded-lg border border-line bg-surface-subtle p-3" role="status" data-concepto-medico>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={restringe ? 'danger' : 'success'}>{NOMBRES_CONCEPTO[concepto.concepto]}</Badge>
        <span className="text-xs text-ink-secondary">
          {formatTemplate(texts.examen, { tipo: NOMBRES_TIPO_EXAMEN[concepto.tipoExamen], fecha: formatFecha(concepto.fechaExamen) })}
        </span>
        <Button variant="ghost" size="sm" onClick={() => setConcepto(null)} className="ml-auto">
          {texts.ocultarConcepto}
        </Button>
      </div>
      {restringe && <p className="text-sm text-danger">{texts.conceptoRestringe}</p>}
      <p className="text-xs text-ink-subtle">
        {formatTemplate(texts.autorizacion, {
          fecha: formatFechaHora(concepto.autorizacion.fecha),
          version: concepto.autorizacion.version,
        })}
      </p>
    </div>
  );
}
