/** Clases compartidas del sistema de diseño (zinc, alta precisión). */

/** Anillo de foco visible del sistema de diseño: `ring-2 ring-zinc-900/20 ring-offset-2`. */
export const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/20 focus-visible:ring-offset-2 focus-visible:ring-offset-white';

/** Superficie de tarjeta: blanca, `rounded-xl`, borde zinc-200/80 y `shadow-xs` como máximo. */
export const cardSurface = 'rounded-xl border border-zinc-200/80 bg-white shadow-xs';

/**
 * Respuesta táctil de tarjetas y botones (sistema de diseño): hover sube 1px con sombra xs, press escala .98.
 * Solo `transform`/`box-shadow`, 150ms ease-out; nada con `prefers-reduced-motion`.
 */
export const pressable =
  'transition-[transform,box-shadow,background-color,border-color,color] duration-150 ease-out hover:-translate-y-px hover:shadow-xs active:translate-y-0 active:scale-[0.98] motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100';
