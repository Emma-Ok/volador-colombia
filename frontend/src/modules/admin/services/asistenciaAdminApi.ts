import type {
  AsistenciasPersona,
  Audiencia,
  CrearEmpresaOrigenPayload,
  EmpresaOrigenCambios,
  EmpresasOrigen,
  ProgramaContenido,
} from '@volador/shared';
import { API_ASISTENCIA } from '@volador/shared/asistencia/reglas';
import { esBlob, json, obtener, pedir, type ApiResult } from '@core/api/cliente';
import { isProgramaContenido } from '@modules/admin/lib/admin';
import { isAsistenciasPersona, isEmpresasOrigen } from '@modules/admin/lib/asistencia';

/** Asistencia con formulario en el panel (solo rol sst; el backend responde 403 al de consulta). */
export const asistenciaAdminApi = {
  dePersona: (personaId: string): Promise<ApiResult<AsistenciasPersona>> =>
    obtener(API_ASISTENCIA.dePersona(personaId), isAsistenciasPersona),
  /** Sin reintentos: cada descarga queda en la auditoría. */
  csv: (cursoId: string, desde: string, hasta: string): Promise<ApiResult<Blob>> =>
    pedir(API_ASISTENCIA.csv(cursoId, desde, hasta), { method: 'GET' }, esBlob, { leer: 'blob', timeoutMs: 60_000, reintentos: 0 }),
  /** `null` quita el formulario del módulo. */
  guardarFormulario: (audiencia: Audiencia, actividadId: string, formulario: unknown): Promise<ApiResult<ProgramaContenido>> =>
    pedir(API_ASISTENCIA.formulario(audiencia, actividadId), json('PUT', { formulario }), isProgramaContenido),
  crearEmpresa: (payload: CrearEmpresaOrigenPayload): Promise<ApiResult<EmpresasOrigen>> =>
    pedir(API_ASISTENCIA.empresas, json('POST', payload), isEmpresasOrigen),
  cambiarEmpresa: (id: string, cambios: EmpresaOrigenCambios): Promise<ApiResult<EmpresasOrigen>> =>
    pedir(API_ASISTENCIA.empresa(id), json('PATCH', cambios), isEmpresasOrigen),
};
