import type {
  AdminSesion,
  EnlaceFormato,
  ImportacionResultado,
  RevocarPayload,
  TrabajadorBasico,
  TrabajadorCambios,
  TrabajadorPayload,
} from '@volador/shared';
import { API_ADMIN } from '@volador/shared/reglas';
import {
  isAdminSesion,
  isApiError,
  isEnlaceFormato,
  isImportacionResultado,
  isObjetoConTrabajador,
  isSolicitudCodigo,
  isTrabajadorBasico,
} from '@modules/admin/lib/admin';

/**
 * Cliente de `/api/admin/*` para las islas del panel (mismo origen; la cookie httpOnly `sst_admin` viaja sola).
 * Todo POST/PATCH lleva JSON (defensa CSRF del backend), también las acciones sin datos (`{}`).
 */
export type AdminResult<T> =
  | { readonly ok: true; readonly data: T }
  /** `status: 0` = sin red. `message` viene del backend en español. */
  | { readonly ok: false; readonly status: number; readonly code: string; readonly message: string };

async function send<T>(url: string, init: RequestInit, isT: ((value: unknown) => value is T) | null): Promise<AdminResult<T>> {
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

function json(method: 'POST' | 'PATCH', body: unknown): RequestInit {
  return { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
}

export function solicitarCodigo(email: string): Promise<AdminResult<{ readonly enviado: true }>> {
  return send(API_ADMIN.solicitarCodigo, json('POST', { email }), isSolicitudCodigo);
}

export function verificarCodigo(email: string, codigo: string): Promise<AdminResult<AdminSesion>> {
  return send(API_ADMIN.verificarCodigo, json('POST', { email, codigo }), isAdminSesion);
}

export function logoutAdmin(): Promise<AdminResult<void>> {
  return send<void>(API_ADMIN.logout, { method: 'POST' }, null);
}

export function crearTrabajador(payload: TrabajadorPayload): Promise<AdminResult<TrabajadorBasico>> {
  return send(API_ADMIN.trabajadores(), json('POST', payload), isTrabajadorBasico);
}

export function editarTrabajador(id: string, cambios: TrabajadorCambios): Promise<AdminResult<TrabajadorBasico>> {
  return send(API_ADMIN.trabajador(id), json('PATCH', cambios), isTrabajadorBasico);
}

export function importarCsv(csv: string): Promise<AdminResult<ImportacionResultado>> {
  return send(API_ADMIN.importar, json('POST', { csv }), isImportacionResultado);
}

export function reiniciarTrabajador(id: string): Promise<AdminResult<{ readonly trabajador: unknown }>> {
  return send(API_ADMIN.reiniciar(id), json('POST', {}), isObjetoConTrabajador);
}

export function revocarCertificado(codigo: string, payload: RevocarPayload): Promise<AdminResult<void>> {
  return send<void>(API_ADMIN.revocar(codigo), json('POST', payload), null);
}

/** Enlace firmado (60 s) al PDF de un formato enviado. La consulta queda en la auditoría. */
export function enlaceFormato(trabajadorId: string, formatoId: string): Promise<AdminResult<EnlaceFormato>> {
  return send(API_ADMIN.formatoEnlace(trabajadorId, formatoId), json('POST', {}), isEnlaceFormato);
}
