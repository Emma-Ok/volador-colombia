import { useSyncExternalStore } from 'react';

function suscribir(avisar: () => void): () => void {
  window.addEventListener('online', avisar);
  window.addEventListener('offline', avisar);
  return () => {
    window.removeEventListener('online', avisar);
    window.removeEventListener('offline', avisar);
  };
}

/**
 * `false` cuando el navegador sabe que no hay red (`navigator.onLine`). Con señal débil puede decir `true` sin que
 * haya datos: por eso es un aviso, no una garantía (los envíos igual se marcan `sin_red` si fallan). En el
 * servidor, `true` (mismo HTML al hidratar).
 */
export function useEnLinea(): boolean {
  return useSyncExternalStore(
    suscribir,
    () => navigator.onLine,
    () => true,
  );
}
