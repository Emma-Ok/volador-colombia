/** Lógica pura de `Tabs` (teclado y URL): sin DOM, para las pruebas. */

/**
 * Índice del tab que queda activo tras una tecla (patrón de pestañas de WAI-ARIA): flechas con vuelta al otro
 * extremo, Inicio y Fin. `null` si la tecla no mueve nada.
 */
export function indiceTrasTecla(actual: number, tecla: string, total: number): number | null {
  if (total <= 0) return null;
  switch (tecla) {
    case 'ArrowRight':
      return (actual + 1) % total;
    case 'ArrowLeft':
      return (actual - 1 + total) % total;
    case 'Home':
      return 0;
    case 'End':
      return total - 1;
    default:
      return null;
  }
}

/** El tab que pide la URL (`?tab=`), si existe; si no, el de respaldo. */
export function tabDeUrl(search: string, parametro: string, ids: readonly string[], respaldo: string): string {
  const pedido = new URLSearchParams(search).get(parametro);
  return pedido !== null && ids.includes(pedido) ? pedido : respaldo;
}

/** La misma URL con `?tab=` apuntando a `id` (el primero se omite, para que la URL base siga siendo la de siempre). */
export function urlConTab(href: string, parametro: string, id: string, primero: string): string {
  const url = new URL(href);
  if (id === primero) url.searchParams.delete(parametro);
  else url.searchParams.set(parametro, id);
  return `${url.pathname}${url.search}${url.hash}`;
}
