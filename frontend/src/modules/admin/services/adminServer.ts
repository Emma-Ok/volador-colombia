import { z } from 'zod';
import {
  API_ADMIN,
  AdminSesionSchema,
  ConsolidadoPeligrosSchema,
  ListaTrabajadoresSchema,
  ResumenAdminSchema,
  TrabajadorDetalleSchema,
} from '@volador/shared';
import { getFromApi } from '@core/api/apiBinding';
import type { FiltrosLista } from '@modules/admin/lib/admin';

/**
 * Carga de datos del panel en el servidor (páginas `/admin/**`, SSR) por el Service Binding, reenviando la
 * cookie `sst_admin`. Las respuestas se validan con los esquemas compartidos.
 */
export type AdminLoad<T> =
  | { readonly kind: 'ok'; readonly data: T }
  | { readonly kind: 'unauthenticated' }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'unavailable' };

async function load<S extends z.ZodType>(path: string, request: Request, schema: S): Promise<AdminLoad<z.output<S>>> {
  let response: Response;
  try {
    response = await getFromApi(path, request);
  } catch (error) {
    console.error('[admin] el backend no respondió', error);
    return { kind: 'unavailable' };
  }
  if (response.status === 401) return { kind: 'unauthenticated' };
  if (response.status === 404) return { kind: 'not-found' };
  if (!response.ok) return { kind: 'unavailable' };
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) {
    console.error('[admin] respuesta inesperada del backend', path, parsed.error.issues[0]);
    return { kind: 'unavailable' };
  }
  return { kind: 'ok', data: parsed.data };
}

export const loadAdminSesion = (request: Request) => load(API_ADMIN.me, request, AdminSesionSchema);

export const loadResumen = (request: Request) => load(API_ADMIN.resumen, request, ResumenAdminSchema);

export const loadTrabajadores = (request: Request, filtros: FiltrosLista) =>
  load(
    API_ADMIN.trabajadores({
      buscar: filtros.buscar || undefined,
      estado: filtros.estado,
      tipo: filtros.tipo,
      pagina: filtros.pagina,
    }),
    request,
    ListaTrabajadoresSchema,
  );

export const loadTrabajador = (request: Request, id: string) => load(API_ADMIN.trabajador(id), request, TrabajadorDetalleSchema);

export const loadConsolidadoPeligros = (request: Request) => load(API_ADMIN.peligros, request, ConsolidadoPeligrosSchema);

/** El panel muestra datos personales: nunca en caché compartida. */
export const ADMIN_NO_STORE = 'private, no-store';
