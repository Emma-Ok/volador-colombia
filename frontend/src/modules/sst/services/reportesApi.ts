import type { CanalPublico, CrearReportePayload, MisReportes, ReporteCreado } from '@volador/shared';
import { API_REPORTES, REGLAS_DOCUMENTOS } from '@volador/shared/reglas';
import { json, obtener, pedir, type ApiResult } from '@core/api/cliente';
import { subirArchivo, type OpcionesSubida } from '@core/api/subida';
import { esCanalPublico, esMisReportes, esReporteCreado } from '@modules/sst/lib/reportes';

/** Reportes de actos y condiciones inseguras sobre el cliente común: crear, foto, "Mis reportes" y canal público. */

/** `clave` (UUID): la misma en cada reintento del mismo envío; el servidor no crea otro reporte. */
export function crearReporte(payload: CrearReportePayload, clave: string): Promise<ApiResult<ReporteCreado>> {
  const init = json('POST', payload);
  const headers = { 'content-type': 'application/json', [REGLAS_DOCUMENTOS.cabeceraIdempotencia]: clave };
  return pedir(API_REPORTES.crear, { ...init, headers }, esReporteCreado);
}

export function subirFotoReporte(
  id: string,
  foto: File,
  { clave, ...opciones }: OpcionesSubida & { readonly clave: string },
): Promise<ApiResult<ReporteCreado>> {
  return subirArchivo(API_REPORTES.foto(id), foto, esReporteCreado, { [REGLAS_DOCUMENTOS.cabeceraIdempotencia]: clave }, opciones);
}

export function misReportes(): Promise<ApiResult<MisReportes>> {
  return obtener(API_REPORTES.mios, esMisReportes);
}

export function canalReportes(): Promise<ApiResult<CanalPublico>> {
  return obtener(API_REPORTES.canal, esCanalPublico);
}
