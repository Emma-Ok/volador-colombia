import { useCallback, useEffect, useRef, useState } from 'react';

/** Copia del recuadro (como imagen, en un canvas aparte) antes de redimensionarlo. `null` si no se puede. */
function copiar(canvas: HTMLCanvasElement): HTMLCanvasElement | null {
  try {
    const copia = document.createElement('canvas');
    copia.width = canvas.width;
    copia.height = canvas.height;
    const ctx = copia.getContext('2d');
    if (!ctx || canvas.width === 0 || canvas.height === 0) return null;
    ctx.drawImage(canvas, 0, 0);
    return copia;
  } catch {
    return null;
  }
}

/** Alto del recuadro en px CSS; el ancho lo da el contenedor (máx. 560). */
export const ALTO = 180;
/** Resolución máxima del PNG (el backend acepta hasta 2000 × 1000). */
const ESCALA_MAX = 2;

/** Ajusta la resolución del canvas al ancho real (y al devicePixelRatio) y el estilo del trazo. Borra el contenido. */
function prepararTrazo(canvas: HTMLCanvasElement): void {
  const escala = Math.min(window.devicePixelRatio || 1, ESCALA_MAX);
  canvas.width = Math.round(canvas.clientWidth * escala);
  canvas.height = Math.round(ALTO * escala);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(escala, 0, 0, escala, 0, 0);
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#18181b';
}

function punto(event: React.PointerEvent<HTMLCanvasElement>) {
  const rect = event.currentTarget.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

/** Puntos del movimiento: los eventos agrupados si el navegador los da (trazo más suave en pantallas rápidas). */
function puntosDelEvento(event: React.PointerEvent<HTMLCanvasElement>) {
  const eventos = typeof event.nativeEvent.getCoalescedEvents === 'function' ? event.nativeEvent.getCoalescedEvents() : [];
  if (eventos.length === 0) return [punto(event)];
  const rect = event.currentTarget.getBoundingClientRect();
  return eventos.map((e) => ({ x: e.clientX - rect.left, y: e.clientY - rect.top }));
}

/** Borra todo el canvas (sin la transformación de escala). */
function limpiar(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
}

/**
 * Prepara el canvas y lo mantiene al girar el teléfono: cambiar el ancho lo redimensiona (y lo borra), así que antes
 * se copia la firma como imagen y después se vuelve a dibujar (reducida si quedó más angosto). Si no se puede
 * copiar, `onPerdida`.
 */
function useConservarAlGirar(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  firmadoRef: React.RefObject<boolean>,
  dimensionar: () => void,
  onPerdida: () => void,
) {
  useEffect(() => {
    dimensionar();
    // Girar el teléfono cambia el ancho: el canvas se redimensiona (lo que lo borra), así que antes se copia la
    // firma como imagen y después se vuelve a dibujar (reducida si el recuadro quedó más angosto). Si no se puede
    // copiar, se avisa que hay que firmar de nuevo.
    let ancho = canvasRef.current?.clientWidth ?? 0;
    const onResize = () => {
      const canvas = canvasRef.current;
      const nuevo = canvas?.clientWidth ?? 0;
      if (!canvas || nuevo === ancho) return;
      const anterior = ancho;
      ancho = nuevo;
      const copia = firmadoRef.current ? copiar(canvas) : null;
      dimensionar();
      if (!firmadoRef.current) return;
      const ctx = canvas.getContext('2d');
      if (copia && ctx && anterior > 0) {
        const escala = Math.min(1, nuevo / anterior);
        ctx.drawImage(copia, 0, 0, anterior * escala, ALTO * escala);
        return;
      }
      onPerdida();
    };
    // ResizeObserver y no solo `resize`: en los navegadores internos (WhatsApp, Instagram) el recuadro puede nacer con
    // ancho 0 y tomar su ancho real después, sin que la ventana cambie de tamaño; entonces quedaba sin resolución.
    const observador = typeof ResizeObserver === 'function' && canvasRef.current ? new ResizeObserver(onResize) : null;
    if (observador && canvasRef.current) observador.observe(canvasRef.current);
    window.addEventListener('resize', onResize);
    return () => {
      observador?.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [canvasRef, firmadoRef, dimensionar, onPerdida]);
}

/**
 * Trazo con Pointer Events sobre el `<canvas>`: dibuja, marca si hay firma, la borra y la conserva al girar el
 * teléfono (si no se puede, `perdida`).
 */
export function useTrazoFirma(disabled: boolean, onChange: ((firmado: boolean) => void) | undefined) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const trazando = useRef(false);
  const ultimo = useRef<{ x: number; y: number } | null>(null);
  const [firmado, setFirmado] = useState(false);
  const firmadoRef = useRef(false);
  const [perdida, setPerdida] = useState(false);

  /** Ajusta la resolución del canvas al ancho real (y al devicePixelRatio). Borra el contenido. */
  const dimensionar = useCallback(() => {
    if (canvasRef.current) prepararTrazo(canvasRef.current);
  }, []);

  const marcar = useCallback(
    (valor: boolean) => {
      firmadoRef.current = valor;
      if (valor) setPerdida(false);
      setFirmado((antes) => {
        if (antes !== valor) onChange?.(valor);
        return valor;
      });
    },
    [onChange],
  );

  const alPerder = useCallback(() => {
    marcar(false);
    setPerdida(true);
  }, [marcar]);
  useConservarAlGirar(canvasRef, firmadoRef, dimensionar, alPerder);

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    // Si el recuadro nació sin ancho, se prepara ahora (si no, el trazo no se vería ni se exportaría).
    if (event.currentTarget.width === 0) dimensionar();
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
    const puntos = puntosDelEvento(event);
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
    if (canvasRef.current) limpiar(canvasRef.current);
    marcar(false);
  };

  return { canvasRef, firmado, perdida, onPointerDown, onPointerMove, terminar, borrar };
}
