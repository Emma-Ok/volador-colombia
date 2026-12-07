import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MOTION } from '@core/ui/motion/MotionList';

/**
 * `inline`: en su sitio. `native`: Fullscreen API (Android, escritorio). `overlay`: capa negra a pantalla completa
 * dentro de la página, para iPhone (Safari no permite `requestFullscreen` sobre un `<div>`).
 */
export type FullscreenMode = 'inline' | 'native' | 'overlay';

interface LockableOrientation {
  lock: (orientation: 'landscape') => Promise<void>;
  unlock?: () => void;
}

function lockableOrientation(): LockableOrientation | undefined {
  const orientation: unknown = typeof screen === 'undefined' ? undefined : screen.orientation;
  if (typeof orientation !== 'object' || orientation === null || !('lock' in orientation)) return undefined;
  return typeof orientation.lock === 'function' ? (orientation as LockableOrientation) : undefined;
}

function supportsPopover(el: HTMLElement): boolean {
  return typeof el.showPopover === 'function' && typeof el.hidePopover === 'function';
}

/**
 * Lleva un elemento (el "escenario" de un video) a pantalla completa sin moverlo en el DOM: un iframe que cambia
 * de padre se recarga y el video volvería a empezar.
 *
 * 1. Si existe la Fullscreen API, la usa e intenta girar a horizontal (`screen.orientation.lock`, en silencio).
 * 2. Si no existe o el navegador la rechaza (iPhone), usa una capa `overlay`: el escenario sube a la capa superior
 *    con la Popover API (sale de cualquier hoja o diálogo transformado), se bloquea el scroll de la página, Esc la
 *    cierra antes que el diálogo que la contiene y el foco queda dentro.
 * 3. Al salir, el foco vuelve al botón que la abrió (`triggerRef`).
 *
 * La entrada de la capa es un fundido de 200ms; con `prefers-reduced-motion` aparece sin transición.
 */
/** Pantalla completa nativa (y horizontal si se puede); `false` si no existe o el navegador la rechaza. */
async function pedirNativa(stage: HTMLElement): Promise<boolean> {
  if (typeof stage.requestFullscreen !== 'function' || !document.fullscreenEnabled) return false;
  try {
    await stage.requestFullscreen({ navigationUI: 'hide' });
  } catch {
    // Sin permiso o sin soporte real: sigue con la capa.
    return false;
  }
  try {
    lockableOrientation()
      ?.lock('landscape')
      .catch(() => undefined);
  } catch {
    // Bloquear la orientación es opcional.
  }
  return true;
}

/** Fundido de 200ms al abrir la capa (sin transición con `prefers-reduced-motion`). */
function fundidoDeEntrada(stage: HTMLElement): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || typeof stage.animate !== 'function') return;
  stage.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: MOTION.duration * 1000,
    easing: `cubic-bezier(${MOTION.ease.join(',')})`,
  });
}

export function useFullscreenStage<T extends HTMLElement>() {
  const stageRef = useRef<T>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [mode, setMode] = useState<FullscreenMode>('inline');
  const modeRef = useRef<FullscreenMode>('inline');
  modeRef.current = mode;

  const enter = useCallback(async () => {
    const stage = stageRef.current;
    if (!stage || modeRef.current !== 'inline') return;
    setMode((await pedirNativa(stage)) ? 'native' : 'overlay');
  }, []);

  const exit = useCallback(() => {
    if (modeRef.current === 'native' && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
      return;
    }
    setMode('inline');
  }, []);

  // Fullscreen nativa: el navegador la cierra con Esc, el gesto atrás o el botón del sistema.
  useEffect(() => {
    const onChange = () => {
      if (document.fullscreenElement === null && modeRef.current === 'native') {
        try {
          lockableOrientation()?.unlock?.();
        } catch {
          // Algunos navegadores lanzan si no había bloqueo.
        }
        setMode('inline');
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  // Capa: capa superior, scroll bloqueado y Esc propio. Se aplica antes de pintar para no mostrar un fotograma
  // intermedio con el escenario fuera de lugar.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (mode !== 'overlay' || !stage) return;
    const popover = supportsPopover(stage);
    if (popover) {
      stage.setAttribute('popover', 'manual');
      stage.showPopover();
    }
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = 'hidden';

    // En captura y sobre `window`: llega antes que el manejador de Esc del diálogo u hoja que contiene el video.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setMode('inline');
    };
    window.addEventListener('keydown', onKey, { capture: true });

    fundidoDeEntrada(stage);
    closeRef.current?.focus({ preventScroll: true });

    return () => {
      window.removeEventListener('keydown', onKey, { capture: true });
      root.style.overflow = previousOverflow;
      if (popover) {
        if (stage.matches(':popover-open')) stage.hidePopover();
        stage.removeAttribute('popover');
      }
    };
  }, [mode]);

  // Al volver a `inline` (desde cualquiera de los dos modos), el foco regresa al botón.
  const previousMode = useRef<FullscreenMode>('inline');
  useEffect(() => {
    if (previousMode.current !== 'inline' && mode === 'inline') triggerRef.current?.focus({ preventScroll: true });
    if (mode === 'native') closeRef.current?.focus({ preventScroll: true });
    previousMode.current = mode;
  }, [mode]);

  return { stageRef, triggerRef, closeRef, mode, expanded: mode !== 'inline', enter, exit } as const;
}
