import type {
  EnviarRespuestasPayload,
  EstadoCurso,
  HeartbeatPayload,
  IdentificacionPayload,
  IntentoActivo,
  LoginPayload,
  ProgresoVideo,
  RegistroPeligrosResultado,
  ResultadoIntento,
  SesionTrabajador,
} from '@volador/shared';
import { API_SST } from '@volador/shared/reglas';
import {
  isApiError,
  isEstadoCurso,
  isIntentoActivo,
  isProgresoVideo,
  isRegistroPeligrosResultado,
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

export function fetchEstado(cursoId: string): Promise<ApiResult<EstadoCurso>> {
  return send(API_SST.estado(cursoId), { method: 'GET', headers: { accept: 'application/json' } }, isEstadoCurso);
}

/** Abre un intento o retoma el abierto (mismas preguntas). */
export function iniciarIntento(cursoId: string): Promise<ApiResult<IntentoActivo>> {
  return send(API_SST.intentos(cursoId), postJson({}), isIntentoActivo);
}

/** El servidor califica; la respuesta no revela cuáles opciones eran las correctas. */
export function enviarRespuestas(payload: EnviarRespuestasPayload): Promise<ApiResult<ResultadoIntento>> {
  return send(API_SST.respuestas(payload.intentoId), postJson(payload), isResultadoIntento);
}

/** Paso 3: se guarda una sola vez; si el curso lo exige, el servidor emite el certificado en la misma petición. */
export function registrarPeligros(payload: IdentificacionPayload): Promise<ApiResult<RegistroPeligrosResultado>> {
  return send(API_SST.peligros(payload.cursoId), postJson(payload), isRegistroPeligrosResultado);
}
