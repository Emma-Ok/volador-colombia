import {
  PRIORIDADES_NOTIFICACION,
  queryNotificaciones,
  type FiltrosNotificacionesQuery,
  type PrioridadNotificacion,
} from '@volador/shared/notificaciones-reglas';
import { adminContent } from '@modules/admin/data/admin.data';

const esPrioridad = (v: string | null): v is PrioridadNotificacion => (PRIORIDADES_NOTIFICACION as readonly (string | null)[]).includes(v);

/** Filtros de `/admin/notificaciones` desde la URL (valores inválidos se ignoran). */
export function filtrosNotificacionesDesdeUrl(url: URL): FiltrosNotificacionesQuery {
  const prioridad = url.searchParams.get('prioridad');
  const pagina = Number.parseInt(url.searchParams.get('pagina') ?? '1', 10);
  return {
    noLeidas: url.searchParams.get('noLeidas') === '1' || undefined,
    prioridad: esPrioridad(prioridad) ? prioridad : undefined,
    pagina: Number.isInteger(pagina) && pagina > 1 && pagina <= 10_000 ? pagina : undefined,
  };
}

/** Enlace de la bandeja con esos filtros (sin `porPagina`: la página usa el valor por defecto). */
export function notificacionesHref(filtros: FiltrosNotificacionesQuery): string {
  return `${adminContent.routes.notificaciones}${queryNotificaciones({ ...filtros, porPagina: undefined })}`;
}
