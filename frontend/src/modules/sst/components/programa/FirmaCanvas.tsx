import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useRef, useState } from 'react';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { focusRing } from '@core/ui/tokens';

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
}

/** Alto del recuadro en px CSS; el ancho lo da el contenedor (máx. 560). */
const ALTO = 180;
/** Resolución máxima del PNG (el backend acepta hasta 2000 × 1000). */
const ESCALA_MAX = 2;

/**
 * Recuadro de firma con Pointer Events (dedo, lápiz o mouse) sobre un `<canvas>`. Trazo negro sobre fondo
 * transparente; `touch-action: none` evita que el gesto desplace la página. Se exporta como PNG.
 */
export const FirmaCanvas = forwardRef<FirmaCanvasHandle, FirmaCanvasProps>(function FirmaCanvas(
  { label, hint, clearLabel, error, disabled = false, onChange },
  ref,
) {
  const id = useId();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const trazando = useRef(false);
  const ultimo = useRef<{ x: number; y: number } | null>(null);
  const [firmado, setFirmado] = useState(false);

  /** Ajusta la resolución del canvas al ancho real (y al devicePixelRatio). Borra el contenido. */
  const dimensionar = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const escala = Math.min(window.devicePixelRatio || 1, ESCALA_MAX);
    const ancho = canvas.clientWidth;
    canvas.width = Math.round(ancho * escala);
    canvas.height = Math.round(ALTO * escala);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(escala, 0, 0, escala, 0, 0);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#18181b';
  }, []);

  const marcar = useCallback(
    (valor: boolean) => {
      setFirmado((antes) => {
        if (antes !== valor) onChange?.(valor);
        return valor;
      });
    },
    [onChange],
  );

  useEffect(() => {
    dimensionar();
    // Girar el teléfono cambia el ancho: se redimensiona y la firma se vuelve a trazar.
    let ancho = canvasRef.current?.clientWidth ?? 0;
    const onResize = () => {
      const nuevo = canvasRef.current?.clientWidth ?? 0;
      if (nuevo === ancho) return;
      ancho = nuevo;
      dimensionar();
      marcar(false);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [dimensionar, marcar]);

  useImperativeHandle(ref, () => ({ png: () => (firmado && canvasRef.current ? canvasRef.current.toDataURL('image/png') : null) }), [firmado]);

  const punto = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    trazando.current = true;
    const p = punto(event);
    ultimo.current = p;
    const ctx = event.currentTarget.getContext('2d');
    // Un toque sin arrastrar deja un punto.
    ctx?.beginPath();
    ctx?.arc(p.x, p.y, 1.1, 0, Math.PI * 2);
    ctx?.fill();
  };

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!trazando.current || disabled) return;
    const ctx = event.currentTarget.getContext('2d');
    const desde = ultimo.current;
    if (!ctx || !desde) return;
    // Eventos agrupados (trazo más suave en pantallas táctiles rápidas).
    const eventos = typeof event.nativeEvent.getCoalescedEvents === 'function' ? event.nativeEvent.getCoalescedEvents() : [];
    const rect = event.currentTarget.getBoundingClientRect();
    const puntos = eventos.length > 0 ? eventos.map((e) => ({ x: e.clientX - rect.left, y: e.clientY - rect.top })) : [punto(event)];
    ctx.beginPath();
    ctx.moveTo(desde.x, desde.y);
    for (const p of puntos) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ultimo.current = puntos.at(-1) ?? desde;
    marcar(true);
  };

  const terminar = () => {
    trazando.current = false;
    ultimo.current = null;
  };

  const borrar = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
    marcar(false);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-end justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span id={`${id}-label`} className="text-sm font-medium text-zinc-900">
            {label}
          </span>
          <span id={`${id}-hint`} className="text-xs text-zinc-500">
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
        aria-describedby={`${id}-hint${error ? ` ${id}-error` : ''}`}
        tabIndex={0}
        data-firma={firmado ? 'firmada' : 'vacia'}
        style={{ height: ALTO, touchAction: 'none' }}
        className={cn(
          'w-full max-w-[560px] cursor-crosshair rounded-lg border border-dashed bg-white',
          error ? 'border-red-600' : 'border-zinc-300',
          disabled && 'cursor-not-allowed opacity-60',
          focusRing,
        )}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={terminar}
        onPointerCancel={terminar}
        onPointerLeave={terminar}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
});
