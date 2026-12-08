/**
 * Registra el service worker (`/sw.js`, alcance `/`). En producción siempre; en `astro dev` solo con
 * `PUBLIC_PWA_DEV=true` (si no, una copia guardada taparía los cambios mientras se desarrolla).
 */
export function registrarServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  if (!import.meta.env.PROD && import.meta.env.PUBLIC_PWA_DEV !== 'true') return;
  const registrar = () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // Sin service worker el portal funciona igual (solo pierde el modo sin conexión).
    });
  };
  if (document.readyState === 'complete') registrar();
  else window.addEventListener('load', registrar, { once: true });
}
