import { useEffect } from 'react';

/**
 * Mantiene la pantalla encendida mientras `active` sea `true` (Screen Wake Lock API).
 * Con detección de soporte: donde no existe (o el navegador lo rechaza: batería baja, permisos), no hace nada.
 * El navegador suelta el bloqueo al ocultar la pestaña; se vuelve a pedir al regresar si sigue activo.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    const request = async () => {
      try {
        const next = await navigator.wakeLock.request('screen');
        if (cancelled) await next.release();
        else sentinel = next;
      } catch {
        // Sin bloqueo: la pantalla se comporta como siempre.
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && (sentinel === null || sentinel.released)) void request();
    };

    void request();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      void sentinel?.release().catch(() => undefined);
      sentinel = null;
    };
  }, [active]);
}
