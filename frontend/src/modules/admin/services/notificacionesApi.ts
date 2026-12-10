import type { ActualizacionRegla, ConteoNotificaciones, ListaNotificaciones, ReglasNotificacion } from '@volador/shared';
import { LIMITES_NOTIFICACION, type FiltrosNotificacionesQuery } from '@volador/shared/notificaciones-reglas';
import { API_ADMIN as RUTAS } from '@volador/shared/reglas';
import { json, pedir, type ApiResult } from '@core/api/cliente';

/**
 * Cliente de `/api/admin/notificaciones` para las islas (sin zod: guardas de forma básica; el servidor ya validó con
 * los esquemas de `@volador/shared`). Los POST llevan `{}` (defensa CSRF del backend).
 */

const esRegistro = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function esConteo(v: unknown): v is ConteoNotificaciones {
  return esRegistro(v) && typeof v['noLeidas'] === 'number';
}

export function esListaNotificaciones(v: unknown): v is ListaNotificaciones {
  return (
    esRegistro(v) &&
    typeof v['noLeidas'] === 'number' &&
    Array.isArray(v['items']) &&
    typeof v['total'] === 'number' &&
    typeof v['pagina'] === 'number'
  );
}

export function esReglasNotificacion(v: unknown): v is ReglasNotificacion {
  return esRegistro(v) && Array.isArray(v['reglas']) && Array.isArray(v['admins']);
}

export const notificacionesApi = {
  conteo: (): Promise<ApiResult<ConteoNotificaciones>> => pedir(RUTAS.notificacionesConteo, { method: 'GET' }, esConteo),
  ultimas: (): Promise<ApiResult<ListaNotificaciones>> =>
    pedir(RUTAS.notificaciones({ porPagina: LIMITES_NOTIFICACION.enCampana }), { method: 'GET' }, esListaNotificaciones),
  listar: (filtros: FiltrosNotificacionesQuery): Promise<ApiResult<ListaNotificaciones>> =>
    pedir(RUTAS.notificaciones(filtros), { method: 'GET' }, esListaNotificaciones),
  leer: (id: string): Promise<ApiResult<ConteoNotificaciones>> => pedir(RUTAS.notificacionLeer(id), json('POST', {}), esConteo),
  leerTodas: (): Promise<ApiResult<ConteoNotificaciones>> => pedir(RUTAS.notificacionesLeerTodas, json('POST', {}), esConteo),
  guardarRegla: (regla: ActualizacionRegla): Promise<ApiResult<ReglasNotificacion>> =>
    pedir(RUTAS.notificacionesReglas, json('PUT', { reglas: [regla] }), esReglasNotificacion),
};
