import { useId, useState } from 'react';
import { REGLAS_DOCUMENTOS, type RequisitoContratista } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { fieldControl, fieldHint, fieldLabel } from '@core/ui/tokens';
import type { DocumentosTexts } from '@modules/sst/domain/types';
import { useTrabajoEnCurso } from '@modules/sst/lib/trabajoEnCurso';
import { noPoseeDocumento } from '@modules/sst/services/capacitacionApi';
import type { Aplicar } from '@modules/sst/services/useSubidaDocumento';

interface NoPoseeFormProps {
  readonly requisito: RequisitoContratista;
  readonly texts: DocumentosTexts;
  readonly aplicar: Aplicar;
}

/** "No poseo este documento": abre el motivo (opcional) y lo registra como novedad. */
export function NoPoseeForm({ requisito, texts, aplicar }: NoPoseeFormProps) {
  const id = useId();
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  useTrabajoEnCurso(abierto && (motivo.trim() !== '' || enviando));

  if (!abierto) {
    return (
      <div>
        <Button variant="ghost" size="sm" icon="ban" onClick={() => setAbierto(true)}>
          {texts.noPosee}
        </Button>
      </div>
    );
  }
  const confirmar = async () => {
    if (enviando) return;
    setEnviando(true);
    const result = await noPoseeDocumento(requisito, motivo);
    setEnviando(false);
    const problema = aplicar(result, texts.toastNoPosee);
    setError(problema);
    if (!problema) setAbierto(false);
  };
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-line p-3">
      <label htmlFor={`${id}-motivo`} className={fieldLabel}>
        {texts.noPoseeMotivo}
      </label>
      <textarea
        id={`${id}-motivo`}
        value={motivo}
        maxLength={REGLAS_DOCUMENTOS.maxMotivo}
        rows={3}
        disabled={enviando}
        onChange={(e) => setMotivo(e.target.value)}
        aria-describedby={`${id}-hint`}
        className={cn(fieldControl, 'py-2')}
      />
      <p id={`${id}-hint`} className={fieldHint}>
        {texts.noPoseeMotivoHint}
      </p>
      {error && (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" icon={enviando ? 'loader' : 'ban'} disabled={enviando} onClick={() => void confirmar()}>
          {texts.noPoseeConfirmar}
        </Button>
        <Button variant="ghost" disabled={enviando} onClick={() => setAbierto(false)}>
          {texts.cancelar}
        </Button>
      </div>
    </div>
  );
}
