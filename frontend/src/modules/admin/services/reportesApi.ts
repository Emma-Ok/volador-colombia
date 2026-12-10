import type {
  ActualizarCanalPayload,
  ActualizarCategoriaPayload,
  ActualizarReportePayload,
  ConfiguracionReportes,
  CrearCategoriaPayload,
  EnlaceFotoReporte,
  ReporteDetalle,
} from '@volador/shared';
import { API_ADMIN as RUTAS } from '@volador/shared/reglas';
import { json, pedir, type ApiResult } from '@core/api/cliente';
import { isEnlaceFormato } from '@modules/admin/lib/admin';
import { esConfiguracionReportes, esReporteDetalle } from '@modules/admin/lib/reportes';

/** Cliente de `/api/admin/reportes` para las islas. Cambiar algo exige el rol sst (el servidor responde 403). */

type Configuracion = Promise<ApiResult<ConfiguracionReportes>>;

export const reportesApi = {
  actualizar: (id: string, cambio: ActualizarReportePayload): Promise<ApiResult<ReporteDetalle>> =>
    pedir(RUTAS.reporte(id), json('PATCH', cambio), esReporteDetalle),
  /** Enlace firmado de 60 s a la foto, atado al admin. */
  enlaceFoto: (id: string): Promise<ApiResult<EnlaceFotoReporte>> => pedir(RUTAS.reporteFotoEnlace(id), json('POST', {}), isEnlaceFormato),
  crearCategoria: (datos: CrearCategoriaPayload): Configuracion =>
    pedir(RUTAS.reporteCategorias, json('POST', datos), esConfiguracionReportes),
  actualizarCategoria: (id: string, cambios: ActualizarCategoriaPayload): Configuracion =>
    pedir(RUTAS.reporteCategoria(id), json('PATCH', cambios), esConfiguracionReportes),
  ordenarCategorias: (ids: readonly string[]): Configuracion =>
    pedir(RUTAS.reporteCategoriasOrden, json('PUT', { ids }), esConfiguracionReportes),
  actualizarCanal: (canal: ActualizarCanalPayload): Configuracion => pedir(RUTAS.reporteCanal, json('PUT', canal), esConfiguracionReportes),
};
