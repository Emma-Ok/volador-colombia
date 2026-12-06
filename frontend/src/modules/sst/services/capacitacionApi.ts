import type {
  EnviarFormatoPayload,
  EnviarRespuestasPayload,
  HeartbeatPayload,
  IdentificacionPayload,
  IntentoActivo,
  LoginPayload,
  ProgramaTrabajador,
  ProgresoVideo,
  RegistroPeligrosResultado,
  ResultadoEnvioFormato,
  ResultadoIntento,
  SesionTrabajador,
  VistaPreviaFormatoPayload,
} from '@volador/shared';
import { API_SST } from '@volador/shared/reglas';
import {
  isApiError,
  isIntentoActivo,
  isProgramaTrabajador,
  isProgresoVideo,
  isRegistroPeligrosResultado,
  isResultadoEnvioFormato,
  isResultadoIntento,
  isSesionTrabajador,
} from '@modules/sst/lib/capacitacion';

/**
 * Cliente de la API de capacitación para las islas (navegador). Mismo origen: `/api/*` lo reenvía el Worker del
 * frontend al backend; la cookie httpOnly de sesión viaja sola.
 */
export type ApiResult<T> =
  | { readonly ok: true; readonly data: T }
  /** `status: 0` = sin red. `message` viene del backend en español (o vacío si no hubo respuesta). */
  | { readonly ok: false; readonly status: number; readonly code: string; readonly message: string };

async function send<T>(
  url: string,
  init: RequestInit,
  isT: ((value: unknown) => value is T) | null,
): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(url, { credentials: 'same-origin', ...init });
  } catch {
    return { ok: false, status: 0, code: 'sin_red', message: '' };
  }
  const body: unknown = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    return isApiError(body)
      ? { ok: false, status: response.status, code: body.error.code, message: body.error.message }
      : { ok: false, status: response.status, code: 'respuesta_invalida', message: '' };
  }
  if (isT === null) return { ok: true, data: undefined as T };
  return isT(body) ? { ok: true, data: body } : { ok: false, status: response.status, code: 'respuesta_invalida', message: '' };
}

function postJson(body: unknown, keepalive = false): RequestInit {
  return { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive };
}

export function login(payload: LoginPayload): Promise<ApiResult<SesionTrabajador>> {
  return send(API_SST.login, postJson(payload), isSesionTrabajador);
}

export function logout(): Promise<ApiResult<void>> {
  return send<void>(API_SST.logout, { method: 'POST' }, null);
}

/** `keepalive`: el envío sobrevive al cierre o cambio de pestaña (heartbeat al ocultar la página). */
export function sendHeartbeat(payload: HeartbeatPayload, keepalive = false): Promise<ApiResult<ProgresoVideo>> {
  return send(API_SST.progreso, postJson(payload, keepalive), isProgresoVideo);
}

/** Estado actual del programa (tras un logro automático: video, evaluación o peligros). */
export function fetchPrograma(): Promise<ApiResult<ProgramaTrabajador>> {
  return send(API_SST.programa, { method: 'GET', headers: { accept: 'application/json' } }, isProgramaTrabajador);
}

/** Marca un formato o enlace como hecho; responde el programa ya recalculado. */
export function completarActividad(actividadId: string): Promise<ApiResult<ProgramaTrabajador>> {
  return send(API_SST.completar(actividadId), postJson({}), isProgramaTrabajador);
}

/** Abre un intento o retoma el abierto (mismas preguntas). */
export function iniciarIntento(cursoId: string): Promise<ApiResult<IntentoActivo>> {
  return send(API_SST.intentos(cursoId), postJson({}), isIntentoActivo);
}

/** El servidor califica; la respuesta no revela cuáles opciones eran las correctas. */
export function enviarRespuestas(payload: EnviarRespuestasPayload): Promise<ApiResult<ResultadoIntento>> {
  return send(API_SST.respuestas(payload.intentoId), postJson(payload), isResultadoIntento);
}

/** Se guarda una sola vez; si con ella el programa queda completo, el servidor emite el certificado. */
export function registrarPeligros(payload: IdentificacionPayload): Promise<ApiResult<RegistroPeligrosResultado>> {
  return send(API_SST.peligros(payload.cursoId), postJson(payload), isRegistroPeligrosResultado);
}

/** Envía el formato firmado (queda inmutable). Si con él el programa queda completo, trae el certificado. */
export function enviarFormato(actividadId: string, payload: EnviarFormatoPayload): Promise<ApiResult<ResultadoEnvioFormato>> {
  return send(API_SST.formatoEnviar(actividadId), postJson(payload), isResultadoEnvioFormato);
}

/** PDF de vista previa (no se guarda). */
export async function vistaPreviaFormato(actividadId: string, payload: VistaPreviaFormatoPayload): Promise<ApiResult<Blob>> {
  let response: Response;
  try {
    response = await fetch(API_SST.formatoVistaPrevia(actividadId), { credentials: 'same-origin', ...postJson(payload) });
  } catch {
    return { ok: false, status: 0, code: 'sin_red', message: '' };
  }
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    return isApiError(body)
      ? { ok: false, status: response.status, code: body.error.code, message: body.error.message }
      : { ok: false, status: response.status, code: 'respuesta_invalida', message: '' };
  }
  return { ok: true, data: await response.blob() };
}
