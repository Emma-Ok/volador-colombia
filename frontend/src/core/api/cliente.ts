/**
 * Cliente único de la API para las islas (navegador). Mismo origen: `/api/*` lo reenvía el Worker del frontend al
 * backend y las cookies httpOnly de sesión viajan solas.
 *
 * - **Errores tipados**: nunca lanza. Devuelve `ApiResult<T>`: los datos (ya validados con su guarda) o un
 *   `ErrorApi` con el `status` HTTP (0 si no hubo respuesta), el `codigo` estable y el `mensaje` del servidor.
 * - **Tiempo límite**: cada pedido se corta a los `timeoutMs` (20 s por defecto) → `tiempo_agotado`.
 * - **Reintento**: solo de lo idempotente (GET/HEAD por defecto) ante falta de red, tiempo agotado o 502/503/504,
 *   con espera creciente. Un POST nunca se repite solo (no duplica envíos), salvo que el llamador lo pida.
 *
 * Sin dependencias del resto de la app (ni alias): lo usan los módulos `sst` y `admin` y sus pruebas.
 */

/** Códigos que produce el propio cliente (no vienen del servidor). */
export type CodigoCliente = 'sin_red' | 'tiempo_agotado' | 'cancelado' | 'respuesta_invalida';

export interface ErrorApi {
  /** Estado HTTP; `0` si no hubo respuesta (sin red, tiempo agotado o cancelado). */
  readonly status: number;
  /** Código estable: el del servidor (`intento_cerrado`, `cedula_duplicada`…) o un `CodigoCliente`. */
  readonly codigo: string;
  /** Mensaje del servidor en español; vacío si no hubo una respuesta de error legible. */
  readonly mensaje: string;
}

export type FalloApi = { readonly ok: false } & ErrorApi;
export type ApiResult<T> = { readonly ok: true; readonly data: T } | FalloApi;

/** Guarda de la respuesta exitosa; `null` = no se espera cuerpo (204 o se ignora). */
export type Guarda<T> = ((valor: unknown) => valor is T) | null;

export interface OpcionesPedido {
  /** Cómo leer el cuerpo de una respuesta exitosa (por defecto JSON). Los errores siempre se leen como JSON. */
  readonly leer?: 'json' | 'blob' | 'texto';
  /** Corte del pedido (ms). Por defecto `TIEMPO_LIMITE_MS`. */
  readonly timeoutMs?: number;
  /** Reintentos ante fallas transitorias. Por defecto 2 en GET/HEAD y 0 en el resto. */
  readonly reintentos?: number;
  /** Cancelación del llamador (`cancelado`). */
  readonly signal?: AbortSignal;
}

export const TIEMPO_LIMITE_MS = 20_000;
/** Espera antes del reintento n (0, 1…): 400 ms, 1,2 s. */
export const ESPERA_REINTENTO_MS = [400, 1200] as const;
const ESTADOS_TRANSITORIOS = new Set([502, 503, 504]);

export function fallo(codigo: string, status = 0, mensaje = ''): FalloApi {
  return { ok: false, status, codigo, mensaje };
}

function esCuerpoDeError(valor: unknown): valor is { readonly codigo: string; readonly mensaje: string } {
  if (typeof valor !== 'object' || valor === null) return false;
  const v = valor as Record<string, unknown>;
  return typeof v['codigo'] === 'string' && typeof v['mensaje'] === 'string';
}

/** Respuesta HTTP (estado + cuerpo ya leído) → `ApiResult`. Común a `fetch` y a las subidas con XHR. */
export function interpretar<T>(status: number, cuerpo: unknown, guarda: Guarda<T>): ApiResult<T> {
  if (status < 200 || status >= 300) {
    return esCuerpoDeError(cuerpo) ? fallo(cuerpo.codigo, status, cuerpo.mensaje) : fallo('respuesta_invalida', status);
  }
  if (guarda === null) return { ok: true, data: undefined as T };
  return guarda(cuerpo) ? { ok: true, data: cuerpo } : fallo('respuesta_invalida', status);
}

/** `true` si vale la pena repetir el pedido (la falla pudo ser de la red o de un servidor de paso). */
export function esTransitorio(error: ErrorApi): boolean {
  return (
    (error.status === 0 && (error.codigo === 'sin_red' || error.codigo === 'tiempo_agotado')) || ESTADOS_TRANSITORIOS.has(error.status)
  );
}

export const esBlob = (valor: unknown): valor is Blob => typeof Blob !== 'undefined' && valor instanceof Blob;
export const esTexto = (valor: unknown): valor is string => typeof valor === 'string';

export function json(method: 'POST' | 'PATCH' | 'PUT', cuerpo: unknown, keepalive = false): RequestInit {
  return { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo), keepalive };
}

async function leerCuerpo(res: Response, leer: OpcionesPedido['leer']): Promise<unknown> {
  if (res.status === 204) return null;
  if (res.ok && leer === 'blob') return res.blob();
  if (res.ok && leer === 'texto') return res.text();
  return res.json().catch(() => null);
}

/** Un intento: `fetch` con tiempo límite y la cancelación del llamador. */
async function intentar<T>(url: string, init: RequestInit, guarda: Guarda<T>, opciones: OpcionesPedido): Promise<ApiResult<T>> {
  const control = new AbortController();
  let porTiempo = false;
  const reloj = setTimeout(() => {
    porTiempo = true;
    control.abort();
  }, opciones.timeoutMs ?? TIEMPO_LIMITE_MS);
  const cancelar = () => control.abort();
  opciones.signal?.addEventListener('abort', cancelar);
  try {
    if (opciones.signal?.aborted) return fallo('cancelado');
    const res = await fetch(url, { credentials: 'same-origin', ...init, signal: control.signal });
    return interpretar(res.status, await leerCuerpo(res, opciones.leer), guarda);
  } catch {
    if (porTiempo) return fallo('tiempo_agotado');
    return fallo(opciones.signal?.aborted ? 'cancelado' : 'sin_red');
  } finally {
    clearTimeout(reloj);
    opciones.signal?.removeEventListener('abort', cancelar);
  }
}

const esperar = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Pide `url` y valida la respuesta con `guarda` (para `leer: 'blob' | 'texto'`, `esBlob` / `esTexto`). */
export async function pedir<T>(url: string, init: RequestInit, guarda: Guarda<T>, opciones: OpcionesPedido = {}): Promise<ApiResult<T>> {
  const metodo = (init.method ?? 'GET').toUpperCase();
  const reintentos = opciones.reintentos ?? (metodo === 'GET' || metodo === 'HEAD' ? ESPERA_REINTENTO_MS.length : 0);
  let resultado = await intentar(url, init, guarda, opciones);
  for (let n = 0; n < reintentos && !resultado.ok && esTransitorio(resultado); n++) {
    await esperar(ESPERA_REINTENTO_MS[Math.min(n, ESPERA_REINTENTO_MS.length - 1)] ?? 0);
    if (opciones.signal?.aborted) return fallo('cancelado');
    resultado = await intentar(url, init, guarda, opciones);
  }
  return resultado;
}

/** GET de JSON (con reintento). */
export function obtener<T>(url: string, guarda: Guarda<T>, opciones?: OpcionesPedido): Promise<ApiResult<T>> {
  return pedir(url, { method: 'GET', headers: { accept: 'application/json' } }, guarda, opciones);
}
