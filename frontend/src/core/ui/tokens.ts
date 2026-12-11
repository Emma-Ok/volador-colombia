/** Clases compartidas del sistema de diseño (DESIGN.md en la raíz). Toda UI nueva parte de aquí. */

/**
 * Anillo de foco visible: sólido en verde Volador (`focus`, 9.9:1 sobre blanco) con separación blanca de 2px, para
 * que se vea a pleno sol y sobre cualquier superficie (WCAG 2.4.7 / 2.4.11).
 */
export const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-white';

/** Superficie de tarjeta: `surface`, `rounded-xl`, borde `line` y sombra `card` como máximo. */
export const cardSurface = 'rounded-xl border border-line bg-surface shadow-card';

/**
 * Control de formulario (input, select, textarea): 44px de alto, texto 16px (sin zoom en iPhone), borde
 * `line-control` (3.6:1), placeholder `ink-subtle` y estados: error (`aria-invalid`), bloqueado (`disabled` /
 * `readOnly` con `data-locked`). La altura la pone cada uso (`h-11` en inputs y selects; textarea con `py-2`).
 */
export const fieldControl = [
  'w-full rounded-lg border border-line-control bg-surface px-3 text-body text-ink shadow-none',
  'placeholder:text-ink-subtle',
  'hover:border-zinc-500',
  'aria-invalid:border-danger aria-invalid:ring-1 aria-invalid:ring-danger',
  'disabled:cursor-not-allowed disabled:border-line-strong disabled:bg-locked-soft disabled:text-ink-secondary',
  'data-[locked]:cursor-default data-[locked]:border-line-strong data-[locked]:bg-locked-soft data-[locked]:text-ink-secondary',
  'transition-colors duration-150 motion-reduce:transition-none',
  focusRing,
].join(' ');

/**
 * Ficha de una barra de filtros (select con la etiqueta adentro, casilla): borde y radio de `fieldControl`, ancho
 * natural y el anillo de foco del control nativo que contiene (que la cubre sin verse). La altura la pone cada uso.
 */
export const filterControl = [
  'relative inline-flex shrink-0 items-center gap-2 rounded-lg border border-line-control bg-surface px-3',
  'text-label font-medium whitespace-nowrap text-ink hover:border-zinc-500',
  'transition-colors duration-150 motion-reduce:transition-none',
  'has-focus-visible:ring-2 has-focus-visible:ring-focus has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-white',
].join(' ');

/** Etiqueta de un campo: 14px, peso 500, `ink`. */
export const fieldLabel = 'text-label font-medium text-ink';

/** Ayuda bajo un campo (formato esperado, de dónde sale el dato). */
export const fieldHint = 'text-label text-ink-secondary';

/** Mensaje de error de un campo: `danger` (6.4:1), siempre acompañado del texto, nunca solo color. */
export const fieldError = 'text-label font-medium text-danger';

/**
 * Respuesta táctil de tarjetas y botones (sistema de diseño): hover sube 1px con sombra `card`, press escala .98.
 * Solo `transform`/`box-shadow`, 150ms ease-out; nada con `prefers-reduced-motion`.
 */
export const pressable =
  'transition-[transform,box-shadow,background-color,border-color,color] duration-150 ease-out hover:-translate-y-px hover:shadow-card active:translate-y-0 active:scale-[0.98] motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100';

/**
 * Tablas de datos (panel admin): cabecera `surface-subtle` con etiquetas `caption` en `ink-secondary` (7.4:1),
 * filas de ≥ 44px separadas por `line-soft`, hover suave y cifras en mono tabular (alineadas a la derecha).
 */
export const tableRoot = 'w-full text-left text-label';
export const tableHead = 'border-b border-line bg-surface-subtle text-caption font-medium text-ink-secondary';
export const tableBody = 'divide-y divide-line-soft';
export const tableRow = 'transition-colors duration-150 hover:bg-surface-subtle motion-reduce:transition-none';
export const tableNumber = 'text-right font-mono tabular-nums';

/**
 * Barra de progreso y stepper (`Progress`): pista `line` de 8px; relleno verde Volador mientras avanza y
 * `success-graphic` al completar. Solo se anima el `transform` del relleno (250ms, nada con reduced-motion).
 */
export const progressTrack = 'h-2 bg-line [&>*]:duration-250 [&>*]:ease-out motion-reduce:[&>*]:transition-none';
export const progressFill = '[&>*]:bg-brand';
export const progressDone = '[&>*]:bg-success-graphic';

/**
 * Opción elegible (radio / casilla en tarjeta): contorno `line-control` (3.6:1) en reposo; elegida = borde `ink`
 * de 2px (borde + ring-1) sobre `surface-subtle`. El estado nunca depende solo del color: el control nativo o el
 * icono de check acompañan.
 */
export const choiceIdle = 'border-line-control hover:border-ink';
export const choiceChecked = 'border-ink bg-surface-subtle ring-1 ring-ink';
