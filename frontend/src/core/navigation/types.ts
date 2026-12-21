import { sinBarraFinal } from '@volador/shared/utilidades';

export interface NavItem {
  readonly label: string;
  readonly href: string;
  /** Si es `true`, solo se marca activo en la ruta exacta (no en subrutas). */
  readonly exact?: boolean;
  /** Otro destino y texto según la audiencia de la sesión (`/cuenta`); sin sesión o sin red queda el de siempre. */
  readonly porAudiencia?: Readonly<Record<string, { readonly href: string; readonly label: string }>>;
}

/** Navegación propia de una sección (módulo) que el header muestra bajo el logotipo. */
export interface SectionNav {
  readonly title: string;
  readonly subtitle: string;
  readonly href: string;
  readonly items: readonly NavItem[];
  readonly label: string;
}

/** `true` si `pathname` corresponde a `href` o (si no es `exact`) a una subruta suya. */
export function isActivePath(pathname: string, href: string, exact = false): boolean {
  const normalize = (p: string) => (p.length > 1 ? sinBarraFinal(p) : p);
  const path = normalize(pathname);
  const target = normalize(href);
  if (target === '/' || exact) return path === target;
  return path === target || path.startsWith(`${target}/`);
}
