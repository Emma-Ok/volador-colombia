import { useEffect, useState } from 'react';

/**
 * `true` si la media query coincide. Empieza en `false` (igual en SSR y en la hidratación)
 * y se actualiza en el cliente: úsalo solo para comportamiento, no para el layout inicial.
 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const update = () => setMatches(mql.matches);
    update();
    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, [query]);
  return matches;
}

/** Vista de dos paneles (breakpoint `desk` = 1024px). */
export const DESKTOP_QUERY = '(min-width: 64rem)';
