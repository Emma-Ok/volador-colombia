import { useEffect, useRef } from 'react';
import type { MediaEvent, MediaLike } from '@modules/sst/services/useVideoProgress';

/** Reproductor del SDK de Cloudflare Stream: la API de `HTMLMediaElement` más sus eventos. */
interface StreamPlayer extends MediaLike {
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

declare global {
  interface Window {
    Stream?: (iframe: HTMLIFrameElement) => StreamPlayer;
  }
}

/** Embebido y SDK oficiales de Stream (la CSP del portal los permite en `frame-src` y `script-src`). */
export const STREAM_IFRAME = 'https://iframe.videodelivery.net';
const STREAM_SDK = 'https://embed.videodelivery.net/embed/sdk.latest.js';

let sdk: Promise<NonNullable<Window['Stream']>> | null = null;

/** Carga el SDK una sola vez por página. */
function cargarSdk(): Promise<NonNullable<Window['Stream']>> {
  sdk ??= new Promise((resolve, reject) => {
    if (window.Stream) return resolve(window.Stream);
    const script = document.createElement('script');
    script.src = STREAM_SDK;
    script.async = true;
    script.onload = () => (window.Stream ? resolve(window.Stream) : reject(new Error('sdk sin Stream')));
    script.onerror = () => {
      sdk = null;
      reject(new Error('sdk no disponible'));
    };
    document.head.append(script);
  });
  return sdk;
}

type Handlers = {
  readonly onLoadedMetadata: (e: MediaEvent) => void;
  readonly onTimeUpdate: (e: MediaEvent) => void;
  readonly onSeeking: (e: MediaEvent) => void;
  readonly onSeeked: (e: MediaEvent) => void;
  readonly onRateChange: (e: MediaEvent) => void;
  readonly onPlay: (e: MediaEvent) => void;
  readonly onPause: () => void;
  readonly onEnded: () => void;
  readonly onError: () => void;
  readonly onWaiting: () => void;
  readonly onPlaying: () => void;
  readonly onCanPlay: () => void;
};

const EVENTOS: readonly (readonly [string, keyof Handlers])[] = [
  ['loadedmetadata', 'onLoadedMetadata'],
  ['timeupdate', 'onTimeUpdate'],
  ['seeking', 'onSeeking'],
  ['seeked', 'onSeeked'],
  ['ratechange', 'onRateChange'],
  ['play', 'onPlay'],
  ['pause', 'onPause'],
  ['ended', 'onEnded'],
  ['error', 'onError'],
  ['waiting', 'onWaiting'],
  ['playing', 'onPlaying'],
  ['canplay', 'onCanPlay'],
];

export interface StreamVideoProps {
  readonly streamId: string;
  readonly title: string;
  readonly handlers: Handlers;
  /** Registra el reproductor en el seguimiento (`useVideoProgress`). */
  readonly conectar: (reproductor: MediaLike | null) => void;
}

/**
 * Video de Cloudflare Stream (`VIDEO_PROVIDER=stream`) con el mismo seguimiento del % visto que el `<video>`: los
 * eventos del SDK llegan a los mismos manejadores (anti-adelanto, velocidad 1× y heartbeats).
 */
export function StreamVideo({ streamId, title, handlers, conectar }: StreamVideoProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    let activo = true;
    let quitar = () => {};
    cargarSdk()
      .then((Stream) => {
        if (!activo) return;
        const player = Stream(iframe);
        const listeners = EVENTOS.map(([tipo, clave]) => {
          const listener = () => handlersRef.current[clave]({ currentTarget: player });
          player.addEventListener(tipo, listener);
          return [tipo, listener] as const;
        });
        conectar(player);
        quitar = () => listeners.forEach(([tipo, listener]) => player.removeEventListener(tipo, listener));
      })
      .catch(() => handlersRef.current.onError());
    return () => {
      activo = false;
      quitar();
      conectar(null);
    };
  }, [streamId, conectar]);

  return (
    <iframe
      ref={iframeRef}
      src={`${STREAM_IFRAME}/${encodeURIComponent(streamId)}?preload=metadata&controls=false`}
      title={title}
      allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
      className="size-full border-0 bg-black"
    />
  );
}
