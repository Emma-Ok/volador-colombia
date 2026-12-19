import { forwardRef, useEffect, useId, useImperativeHandle } from 'react';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { focusRing } from '@core/ui/tokens';
import { ALTO, useTrazoFirma } from '@modules/sst/services/useTrazoFirma';

export interface FirmaCanvasHandle {
  /** PNG de la firma (`data:image/png;base64,…`) o `null` si el recuadro está vacío. */
  readonly png: () => string | null;
}

export interface FirmaCanvasProps {
  readonly label: string;
  readonly hint: string;
  readonly clearLabel: string;
  readonly error?: string | undefined;
  readonly disabled?: boolean;
  /** Avisa cuando el recuadro pasa de vacío a firmado (o al revés). */
  readonly onChange?: (firmado: boolean) => void;
  /** Si al girar el teléfono no se pudo conservar la firma: se muestra al borrarla. */
  readonly lostNotice?: string;
}

/**
 * Recuadro de firma con Pointer Events (dedo, lápiz o mouse) sobre un `<canvas>`. Trazo negro sobre fondo
 * transparente; `touch-action: none` evita que el gesto desplace la página. Se exporta como PNG.
 */
export const FirmaCanvas = forwardRef<FirmaCanvasHandle, FirmaCanvasProps>(function FirmaCanvas(
  { label, hint, clearLabel, error, disabled = false, onChange, lostNotice },
  ref,
) {
  const id = useId();
  const idError = error ? ` ${id}-error` : '';
  const { canvasRef, firmado, perdida, onPointerDown, onPointerMove, terminar, borrar } = useTrazoFirma(disabled, onChange);

  // Navegadores internos (WhatsApp en iPhone): sin esto el gesto sobre el recuadro puede convertirse en desplazamiento
  // o en selección aunque el CSS diga `touch-action: none`. Los oyentes táctiles no pasivos lo impiden.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const evitar = (e: TouchEvent) => e.preventDefault();
    canvas.addEventListener('touchstart', evitar, { passive: false });
    canvas.addEventListener('touchmove', evitar, { passive: false });
    return () => {
      canvas.removeEventListener('touchstart', evitar);
      canvas.removeEventListener('touchmove', evitar);
    };
  }, [canvasRef]);

  useImperativeHandle(ref, () => ({ png: () => (firmado && canvasRef.current ? canvasRef.current.toDataURL('image/png') : null) }), [
    firmado,
  ]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-end justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span id={`${id}-label`} className="text-sm font-medium text-ink">
            {label}
          </span>
          <span id={`${id}-hint`} className="text-xs text-ink-subtle">
            {hint}
          </span>
        </div>
        <Button variant="outline" size="sm" icon="eraser" onClick={borrar} disabled={disabled || !firmado}>
          {clearLabel}
        </Button>
      </div>
      <canvas
        ref={canvasRef}
        role="img"
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-hint${idError}`}
        tabIndex={0}
        data-firma={firmado ? 'firmada' : 'vacia'}
        style={{ height: ALTO, touchAction: 'none', WebkitUserSelect: 'none', userSelect: 'none', WebkitTouchCallout: 'none' }}
        className={cn(
          'w-full max-w-[560px] cursor-crosshair rounded-lg border border-dashed bg-surface',
          error ? 'border-danger' : 'border-line-strong',
          disabled && 'cursor-not-allowed opacity-60',
          focusRing,
        )}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={terminar}
        onPointerCancel={terminar}
        onLostPointerCapture={terminar}
        onContextMenu={(e) => e.preventDefault()}
      />
      {perdida && lostNotice && (
        <p role="alert" className="text-sm font-medium text-warning">
          {lostNotice}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
});
