import '@fontsource/caveat/latin-600.css';
import type { Firma } from '@volador/shared';
import { forwardRef, useId, useImperativeHandle, useRef, useState } from 'react';
import { cn } from '@core/lib/cn';
import { focusRing } from '@core/ui/tokens';
import { FirmaCanvas, type FirmaCanvasHandle } from '@modules/sst/components/programa/FirmaCanvas';
import { FirmaEscrita } from '@modules/sst/components/programa/FirmaEscrita';
import type { CapacitacionFormatoTexts } from '@modules/sst/domain/types/capacitacion';
import { useFirmaEscrita } from '@modules/sst/services/useFirmaEscrita';

export interface FirmaCampoHandle {
  /** La firma a enviar: el trazo si hay uno; si no, el nombre escrito (si es válido y aceptado). `null` si no hay firma. */
  readonly firma: () => Firma | null;
}

export interface FirmaCampoProps {
  readonly label: string;
  readonly hint: string;
  readonly clearLabel: string;
  readonly lostNotice: string;
  /** Nombre registrado de la persona: el que debe escribir en la firma escrita. */
  readonly nombreRegistrado: string;
  readonly texts: CapacitacionFormatoTexts['typedSignature'];
  readonly error?: string | undefined;
  readonly disabled?: boolean;
  /** Avisa cuando hay (o deja de haber) una firma válida, trazada o escrita. */
  readonly onChange?: (firmado: boolean) => void;
}

/**
 * Firma de la persona: recuadro para trazar y, debajo, "¿No puedes firmar? Escribe tu nombre" (nombre igual al
 * registrado + casilla de aceptación, con vista previa manuscrita). Un solo componente para todos los formatos.
 */
export const FirmaCampo = forwardRef<FirmaCampoHandle, FirmaCampoProps>(function FirmaCampo(props, ref) {
  const { label, hint, clearLabel, lostNotice, nombreRegistrado, texts, error, disabled = false, onChange } = props;
  const id = useId();
  const trazoRef = useRef<FirmaCanvasHandle | null>(null);
  const [trazado, setTrazado] = useState(false);
  const escrita = useFirmaEscrita(nombreRegistrado, (valida) => onChange?.(valida), trazado);

  useImperativeHandle(
    ref,
    () => ({
      firma: () => {
        const imagen = trazoRef.current?.png();
        if (imagen) return { tipo: 'trazo', imagen };
        return escrita.valida ? { tipo: 'escrita', nombre: escrita.nombre.trim(), aceptada: true } : null;
      },
    }),
    [escrita.valida, escrita.nombre],
  );

  return (
    <div className="flex flex-col gap-3">
      <FirmaCanvas
        ref={trazoRef}
        label={label}
        hint={hint}
        clearLabel={clearLabel}
        lostNotice={lostNotice}
        error={error}
        disabled={disabled}
        onChange={(firmado) => {
          setTrazado(firmado);
          onChange?.(firmado || escrita.valida);
        }}
      />
      <button
        type="button"
        onClick={escrita.alternar}
        disabled={disabled}
        aria-expanded={escrita.abierto}
        aria-controls={`${id}-escrita`}
        className={cn('w-fit text-sm font-medium text-ink underline underline-offset-4', focusRing)}
      >
        {escrita.abierto ? texts.useDrawing : texts.link}
      </button>
      {escrita.abierto && (
        <FirmaEscrita
          idControl={`${id}-escrita`}
          nombre={escrita.nombre}
          aceptada={escrita.aceptada}
          nombreOk={escrita.nombreOk}
          noCoincide={escrita.noCoincide}
          nombreRegistrado={nombreRegistrado}
          texts={texts}
          disabled={disabled}
          onNombre={escrita.escribir}
          onAceptar={escrita.aceptar}
        />
      )}
    </div>
  );
});
