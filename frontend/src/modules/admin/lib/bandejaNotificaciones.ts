import type { ListaNotificaciones, Notificacion } from '@volador/shared';
import { categoriaDe, CATEGORIAS_NOTIFICACION, type CategoriaNotificacionValor } from '@volador/shared/notificaciones/categorias-reglas';
import type { FiltrosNotificacionesQuery, PrioridadNotificacion } from '@volador/shared/notificaciones-reglas';

/** Tabs de la bandeja de notificaciones (lógica pura: la usan la página SSR, el hook y las pruebas). */

/** Tab de la bandeja: todas, sin leer o una categoría. */
export type TabBandeja = 'todas' | 'sin-leer' | CategoriaNotificacionValor;
export const TABS_FIJOS = ['todas', 'sin-leer'] as const;
export const PARAMETRO_TAB = 'tab';

export const esTabBandeja = (v: unknown): v is TabBandeja =>
  typeof v === 'string' && ((TABS_FIJOS as readonly string[]).includes(v) || (CATEGORIAS_NOTIFICACION as readonly string[]).includes(v));

/** La query de la API para un tab (y la prioridad elegida en la página). */
export function filtrosDeTab(tab: TabBandeja, prioridad: PrioridadNotificacion | undefined, pagina = 1): FiltrosNotificacionesQuery {
  const base = { prioridad, pagina: pagina > 1 ? pagina : undefined };
  if (tab === 'todas') return base;
  if (tab === 'sin-leer') return { ...base, noLeidas: true };
  return { ...base, categoria: tab };
}

/** Tab de la URL (`?tab=`); los enlaces viejos `?noLeidas=1` abren "Sin leer". */
export function tabDesdeUrl(url: URL): TabBandeja {
  const tab = url.searchParams.get(PARAMETRO_TAB);
  if (esTabBandeja(tab)) return tab;
  return url.searchParams.get('noLeidas') === '1' ? 'sin-leer' : 'todas';
}

const CEROS: Readonly<Record<CategoriaNotificacionValor, number>> = {
  reportes: 0,
  capacitacion: 0,
  certificados: 0,
  contratistas: 0,
  otras: 0,
};

/** Contador de no leídas de un tab. */
export function noLeidasDeTab(lista: ListaNotificaciones, tab: TabBandeja): number {
  if (tab === 'todas' || tab === 'sin-leer') return lista.noLeidas;
  return (lista.noLeidasPorCategoria ?? CEROS)[tab];
}

/** La lista tras leer una notificación: su fila, el total y el contador de su categoría. */
export function trasLeer(lista: ListaNotificaciones, n: Notificacion, noLeidas: number, momento: string): ListaNotificaciones {
  if (n.leidaEn !== null) return lista;
  const porCategoria = { ...(lista.noLeidasPorCategoria ?? CEROS) };
  const c = categoriaDe(n.evento);
  porCategoria[c] = Math.max(0, porCategoria[c] - 1);
  const items = lista.items.map((x) => (x.id === n.id ? { ...x, leidaEn: momento } : x));
  return { ...lista, items, noLeidas, noLeidasPorCategoria: porCategoria };
}

/** La lista tras "Marcar todas como leídas". */
export function trasLeerTodas(lista: ListaNotificaciones, momento: string): ListaNotificaciones {
  return {
    ...lista,
    items: lista.items.map((x) => (x.leidaEn === null ? { ...x, leidaEn: momento } : x)),
    noLeidas: 0,
    noLeidasPorCategoria: CEROS,
  };
}
