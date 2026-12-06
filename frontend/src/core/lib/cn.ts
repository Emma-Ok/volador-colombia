import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

export type { ClassValue };

/**
 * tailwind-merge con los tokens propios de `global.css` (DESIGN.md): sin esto, `text-label` se tomaría por un color
 * (y borraría `text-ink`) y `shadow-card` no reemplazaría a `shadow-xs`.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['display', 'title', 'heading', 'body', 'label', 'caption'],
      shadow: ['card', 'raised', 'overlay'],
    },
  },
});

/** Une clases condicionales y resuelve conflictos de Tailwind (la última gana). Base de las primitivas shadcn/ui. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
