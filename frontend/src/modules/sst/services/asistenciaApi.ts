import type { AsistenciaModulo, RegistrarAsistenciaPayload, RegistroAsistencia } from '@volador/shared';
import { API_ASISTENCIA } from '@volador/shared/asistencia/reglas';
import { json, obtener, pedir, type ApiResult } from '@core/api/cliente';
import { isAsistenciaModulo, isRegistroAsistencia } from '@modules/sst/lib/asistencia';

/** Formulario de asistencia de un módulo. `base`: la API del recorrido (`/api/sst` o `/api/contratistas`). */
export const asistenciaApi = {
  cargar: (base: string, actividadId: string): Promise<ApiResult<AsistenciaModulo>> =>
    obtener(API_ASISTENCIA.modulo(base, actividadId), isAsistenciaModulo),
  registrar: (base: string, actividadId: string, payload: RegistrarAsistenciaPayload): Promise<ApiResult<RegistroAsistencia>> =>
    pedir(API_ASISTENCIA.modulo(base, actividadId), json('POST', payload), isRegistroAsistencia),
};
