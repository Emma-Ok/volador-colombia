import { useEffect, useState } from 'react';
import { CACHE_USUARIO, estrategiaDe } from '@core/pwa/rutas';

export interface PaginaGuardada {
  readonly href: string;
  readonly titulo: string;
}

/** Título de la página guardada (sin el " · Volador Colombia" del final). */
function tituloDe(html: string, respaldo: string): string {
  const titulo = /<title>([^<]*)<\/title>/i.exec(html)?.[1]?.split(' · ')[0]?.trim();
  return titulo || respaldo;
}

async function leerPaginasGuardadas(): Promise<PaginaGuardada[]> {
  if (typeof caches === 'undefined' || !(await caches.has(CACHE_USUARIO))) return [];
  const cache = await caches.open(CACHE_USUARIO);
  const origen = window.location.origin;
  const paginas: PaginaGuardada[] = [];
  for (const peticion of await cache.keys()) {
    const url = new URL(peticion.url);
    if (estrategiaDe({ url, method: 'GET', mode: 'navigate', origen }).tipo !== 'pagina-usuario') continue;
    const html = (await (await cache.match(peticion))?.text()) ?? '';
    paginas.push({ href: url.pathname, titulo: tituloDe(html, url.pathname) });
  }
  return paginas;
}

/** Páginas del recorrido que el service worker tiene guardadas (las que se pueden abrir sin red). */
export function usePaginasGuardadas(): readonly PaginaGuardada[] | null {
  const [paginas, setPaginas] = useState<readonly PaginaGuardada[] | null>(null);
  useEffect(() => {
    let vigente = true;
    leerPaginasGuardadas().then(
      (lista) => vigente && setPaginas(lista),
      () => vigente && setPaginas([]),
    );
    return () => {
      vigente = false;
    };
  }, []);
  return paginas;
}
