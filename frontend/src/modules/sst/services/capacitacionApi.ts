import type {
  DocumentosContratista,
  EnviarFormatoPayload,
  EnviarRespuestasPayload,
  HeartbeatPayload,
  IdentificacionPayload,
  IntentoActivo,
  LoginPayload,
  MetadatosSoporte,
  ProgramaTrabajador,
  ProgresoVideo,
  RegistroPeligrosResultado,
  ResultadoEnvioFormato,
  ResultadoIntento,
  SesionTrabajador,
  VistaPreviaFormatoPayload,
} from '@volador/shared';
import { API_CONTRATISTAS, API_SST, CABECERA_METADATOS, REGLAS_DOCUMENTOS, type ApiRecorrido } from '@volador/shared/reglas';
import { nuevoUuid } from '@core/lib/uuid';
import { esBlob, json, obtener, pedir, type ApiResult } from '@core/api/cliente';
import { subirArchivo, type OpcionesSubida } from '@core/api/subida';
import {
  isDocumentosContratista,
  isIntentoActivo,
  isProgramaTrabajador,
  isProgresoVideo,
  isRegistroPeligrosResultado,
  isResultadoEnvioFormato,
  isResultadoIntento,
  isSesionTrabajador,
} from '@modules/sst/lib/capacitacion';

/**
 * API del recorrido (trabajadores y contratistas) sobre el cliente común (`@core/api/cliente`): errores tipados,
 * tiempo límite y reintento de lo idempotente.
 */
export type { ApiResult };

export function login(payload: LoginPayload): Promise<ApiResult<SesionTrabajador>> {
  return pedir(API_SST.login, json('POST', payload), isSesionTrabajador);
}

export function logout(): Promise<ApiResult<void>> {
  return pedir<void>(API_SST.logout, { method: 'POST' }, null);
}

/** `keepalive`: el envío sobrevive al cierre o cambio de pestaña (heartbeat al ocultar la página). */
export function sendHeartbeat(api: ApiRecorrido, payload: HeartbeatPayload, keepalive = false): Promise<ApiResult<ProgresoVideo>> {
  return pedir(api.progreso, json('POST', payload, keepalive), isProgresoVideo);
}

/** Estado actual del programa (tras un logro automático: video, evaluación o peligros). */
export function fetchPrograma(api: ApiRecorrido): Promise<ApiResult<ProgramaTrabajador>> {
  return obtener(api.programa, isProgramaTrabajador);
}

/** Marca un formato o enlace como hecho; responde el programa ya recalculado. */
export function completarActividad(api: ApiRecorrido, actividadId: string): Promise<ApiResult<ProgramaTrabajador>> {
  return pedir(api.completar(actividadId), json('POST', {}), isProgramaTrabajador);
}

/** Abre un intento o retoma el abierto (mismas preguntas). */
export function iniciarIntento(api: ApiRecorrido, cursoId: string): Promise<ApiResult<IntentoActivo>> {
  return pedir(api.intentos(cursoId), json('POST', {}), isIntentoActivo);
}

/** El servidor califica; la respuesta no revela cuáles opciones eran las correctas. */
export function enviarRespuestas(api: ApiRecorrido, payload: EnviarRespuestasPayload): Promise<ApiResult<ResultadoIntento>> {
  return pedir(api.respuestas(payload.intentoId), json('POST', payload), isResultadoIntento);
}

/** Se guarda una sola vez; si con ella el programa queda completo, el servidor emite el certificado. */
export function registrarPeligros(api: ApiRecorrido, payload: IdentificacionPayload): Promise<ApiResult<RegistroPeligrosResultado>> {
  return pedir(api.peligros(payload.cursoId), json('POST', payload), isRegistroPeligrosResultado);
}

/** Envía el formato firmado (queda inmutable). Si con él el programa queda completo, trae el certificado. */
export function enviarFormato(
  api: ApiRecorrido,
  actividadId: string,
  payload: EnviarFormatoPayload,
): Promise<ApiResult<ResultadoEnvioFormato>> {
  return pedir(api.formatoEnviar(actividadId), json('POST', payload), isResultadoEnvioFormato);
}

// ── Documentos del contratista (0013) ───────────────────────────────────────────────────────────────────────

/** Clave de idempotencia de una subida (UUID v4). */
export const nuevaClaveSubida = nuevoUuid;

/** Lo que acompaña al archivo: dosis y fecha (vacunas), vigencia (seguridad social) o datos del soporte (ARL y aptitud). */
export interface ExtraSubida {
  readonly dosis?: number;
  readonly fecha?: string;
  readonly vigencia?: string;
  readonly metadatos?: MetadatosSoporte;
}

/**
 * Sube el soporte de un requisito. Los datos del soporte van en una cabecera, no en la URL. Avance, cortes y
 * cancelación: ver `subirArchivo`.
 */
export function subirDocumento(
  requisito: string,
  archivo: File,
  { metadatos, ...extra }: ExtraSubida,
  { clave, ...opciones }: OpcionesSubida = {},
): Promise<ApiResult<DocumentosContratista>> {
  const cabeceras = {
    'x-nombre-archivo': encodeURIComponent(archivo.name),
    ...(metadatos ? { [CABECERA_METADATOS]: encodeURIComponent(JSON.stringify(metadatos)) } : {}),
    ...(clave ? { [REGLAS_DOCUMENTOS.cabeceraIdempotencia]: clave } : {}),
  };
  return subirArchivo(API_CONTRATISTAS.subirDocumento(requisito, extra), archivo, isDocumentosContratista, cabeceras, opciones);
}

/** "No poseo este documento" (novedad para el responsable SST). */
export function noPoseeDocumento(requisito: string, motivo: string): Promise<ApiResult<DocumentosContratista>> {
  return pedir(API_CONTRATISTAS.noPosee(requisito), json('POST', motivo.trim() ? { motivo: motivo.trim() } : {}), isDocumentosContratista);
}

/** PDF de vista previa (no se guarda). Hasta 30 s: el servidor arma el PDF con la firma. */
export function vistaPreviaFormato(api: ApiRecorrido, actividadId: string, payload: VistaPreviaFormatoPayload): Promise<ApiResult<Blob>> {
  return pedir(api.formatoVistaPrevia(actividadId), json('POST', payload), esBlob, { leer: 'blob', timeoutMs: 30_000 });
}
