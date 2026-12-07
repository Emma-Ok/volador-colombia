import { useEffect, useRef, type RefObject } from 'react';

/**
 * Conecta un manifiesto HLS de Cloudflare Stream al `<video>` propio (sin barra para adelantar: el seguimiento y el
 * bloqueo de saltos y de velocidad siguen en `useVideoProgress`). Usa hls.js (Media Source, se carga solo cuando
 * hace falta) y, si el navegador no lo soporta, el HLS nativo (Safari / iOS). Un error irrecuperable se avisa con
 * `onFatal` (el reproductor muestra su mensaje de error).
 */
export function useHlsSource(videoRef: RefObject<HTMLVideoElement | null>, hlsUrl: string | null, onFatal: () => void): void {
  const onFatalRef = useRef(onFatal);
  onFatalRef.current = onFatal;

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !hlsUrl) return;
    let cancelado = false;
    let destruir: (() => void) | null = null;

    const nativo = () => {
      if (video.canPlayType('application/vnd.apple.mpegurl')) video.src = hlsUrl;
      else onFatalRef.current();
    };

    import('hls.js')
      .then(({ default: Hls }) => {
        if (cancelado) return;
        if (!Hls.isSupported()) return nativo();
        const hls = new Hls({ capLevelToPlayerSize: true });
        let recuperaciones = 0;
        hls.on(Hls.Events.ERROR, (_evento, datos) => {
          if (!datos.fatal) return;
          // Poca señal: reintenta la carga o recupera el decodificador un par de veces antes de rendirse.
          if (recuperaciones++ < 3 && datos.type === Hls.ErrorTypes.NETWORK_ERROR) return hls.startLoad();
          if (recuperaciones < 3 && datos.type === Hls.ErrorTypes.MEDIA_ERROR) return hls.recoverMediaError();
          onFatalRef.current();
        });
        hls.loadSource(hlsUrl);
        hls.attachMedia(video);
        destruir = () => hls.destroy();
      })
      .catch(() => {
        if (!cancelado) nativo();
      });

    return () => {
      cancelado = true;
      destruir?.();
      if (video.getAttribute('src') === hlsUrl) {
        video.removeAttribute('src');
        video.load();
      }
    };
  }, [videoRef, hlsUrl]);
}
