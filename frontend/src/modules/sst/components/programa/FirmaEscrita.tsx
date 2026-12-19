import { useId } from 'react';
import { cn } from '@core/lib/cn';
import { fieldControl } from '@core/ui/tokens';
import type { CapacitacionFormatoTexts } from '@modules/sst/domain/types/capacitacion';

export interface FirmaEscritaProps {
  readonly nombre: string;
  readonly aceptada: boolean;
  readonly nombreOk: boolean;
  readonly noCoincide: boolean;
  readonly nombreRegistrado: string;
  readonly texts: CapacitacionFormatoTexts['typedSignature'];
  readonly disabled: boolean;
  readonly onNombre: (valor: string) => void;
  readonly onAceptar: (valor: boolean) => void;
  readonly idControl: string;
}

/** Formulario de la firma escrita: nombre, casilla de aceptación y vista previa en letra manuscrita (Caveat, local). */
export function FirmaEscrita(props: FirmaEscritaProps) {
  const { nombre, aceptada, nombreOk, noCoincide, nombreRegistrado, texts, disabled, onNombre, onAceptar, idControl } = props;
  const id = useId();
  const aviso = noCoincide ? texts.mismatch.split('{nombre}').join(nombreRegistrado) : null;
  return (
    <div id={idControl} className="flex max-w-[560px] flex-col gap-3 rounded-lg border border-line bg-surface-subtle p-3">
      <label htmlFor={`${id}-nombre`} className="text-sm font-medium text-ink">
        {texts.nameLabel}
      </label>
      <input
        id={`${id}-nombre`}
        type="text"
        autoComplete="name"
        value={nombre}
        disabled={disabled}
        aria-invalid={aviso ? true : undefined}
        aria-describedby={aviso ? `${id}-aviso` : undefined}
        className={cn(fieldControl, aviso && 'border-danger')}
        onChange={(e) => onNombre(e.target.value)}
      />
      {aviso && (
        <p id={`${id}-aviso`} role="alert" className="text-xs text-danger">
          {aviso}
        </p>
      )}
      <label className="flex cursor-pointer items-start gap-2 text-sm text-ink-secondary">
        <input
          type="checkbox"
          checked={aceptada}
          disabled={disabled}
          onChange={(e) => onAceptar(e.target.checked)}
          className="mt-0.5 size-4 shrink-0 accent-zinc-900"
        />
        {texts.accept}
      </label>
      {nombreOk && (
        <div className="flex flex-col gap-1" aria-live="polite">
          <span className="text-xs text-ink-subtle">{texts.preview}</span>
          <span
            className="border-b border-ink pb-1 text-3xl leading-tight break-words text-ink"
            style={{ fontFamily: "'Caveat', cursive" }}
          >
            {nombre.trim().replaceAll(/\s+/gu, ' ')}
          </span>
        </div>
      )}
    </div>
  );
}
