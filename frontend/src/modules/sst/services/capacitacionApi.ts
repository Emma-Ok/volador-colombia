import type {
  DocumentosContratista,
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
import { API_CONTRATISTAS, API_SST, REGLAS_DOCUMENTOS, type ApiRecorrido } from '@volador/shared/reglas';
import { esBlob, fallo, interpretar, json, obtener, pedir, type ApiResult } from '@core/api/cliente';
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

/** Sin avance de la subida durante este tiempo (señal caída): se corta y se ofrece reintentar. */
export const SUBIDA_SIN_AVANCE_MS = 45_000;
/** Ya subido el archivo, lo que se espera la respuesta del servidor. */
export const SUBIDA_ESPERA_RESPUESTA_MS = 60_000;

export interface OpcionesSubida {
  /** Fracción enviada (0…1), para la barra de avance. */
  readonly onProgreso?: (fraccion: number) => void;
  /** "Cancelar": aborta la subida (`codigo: 'cancelado'`). */
  readonly signal?: AbortSignal;
  /**
   * `Idempotency-Key` (UUID, 0022): la misma en cada reintento del mismo archivo. Si el servidor ya lo guardó (la
   * respuesta se perdió por la señal), responde el estado actual sin crear otro archivo.
   */
  readonly clave?: string;
}

/** UUID v4 (con `crypto.randomUUID` si existe; si no, con `getRandomValues`, p. ej. fuera de HTTPS en QA). */
export function nuevaClaveSubida(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * Sube el soporte de un requisito: el cuerpo es el archivo con su `Content-Type` (el servidor comprueba el tipo
 * real por los primeros bytes). Vacunas: `dosis` y `fecha`; seguridad social: `vigencia`.
 *
 * Con XHR (no `fetch`) para informar el avance real de la subida. Sin red → `status: 0` (`sin_red`); sin avance
 * durante `SUBIDA_SIN_AVANCE_MS` o sin respuesta en `SUBIDA_ESPERA_RESPUESTA_MS` → `status: 0` (`tiempo_agotado`);
 * cancelada → `status: 0` (`cancelado`). En los tres casos se puede reintentar con el mismo archivo.
 */
export function subirDocumento(
  requisito: string,
  archivo: File,
  extra: { readonly dosis?: number; readonly fecha?: string; readonly vigencia?: string },
  opciones: OpcionesSubida = {},
): Promise<ApiResult<DocumentosContratista>> {
  const { onProgreso, signal, clave } = opciones;
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    let vigilante = 0;
    let terminado = false;
    const terminar = (resultado: ApiResult<DocumentosContratista>) => {
      if (terminado) return;
      terminado = true;
      window.clearTimeout(vigilante);
      signal?.removeEventListener('abort', cancelar);
      resolve(resultado);
    };
    const vigilar = (ms: number) => {
      window.clearTimeout(vigilante);
      vigilante = window.setTimeout(() => {
        xhr.abort();
        terminar(fallo('tiempo_agotado'));
      }, ms);
    };
    function cancelar() {
      xhr.abort();
      terminar(fallo('cancelado'));
    }
    if (signal?.aborted) return terminar(fallo('cancelado'));
    signal?.addEventListener('abort', cancelar);

    xhr.open('POST', API_CONTRATISTAS.subirDocumento(requisito, extra));
    xhr.withCredentials = true;
    xhr.responseType = 'text';
    xhr.setRequestHeader('content-type', archivo.type || 'application/octet-stream');
    xhr.setRequestHeader('x-nombre-archivo', encodeURIComponent(archivo.name));
    if (clave) xhr.setRequestHeader(REGLAS_DOCUMENTOS.cabeceraIdempotencia, clave);
    xhr.upload.onprogress = (event) => {
      vigilar(SUBIDA_SIN_AVANCE_MS);
      if (event.lengthComputable && event.total > 0) onProgreso?.(Math.min(1, event.loaded / event.total));
    };
    xhr.upload.onload = () => {
      onProgreso?.(1);
      vigilar(SUBIDA_ESPERA_RESPUESTA_MS);
    };
    xhr.onerror = () => terminar(fallo('sin_red'));
    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = xhr.responseText ? (JSON.parse(xhr.responseText) as unknown) : null;
      } catch {
        body = null;
      }
      terminar(interpretar(xhr.status, body, isDocumentosContratista));
    };
    vigilar(SUBIDA_SIN_AVANCE_MS);
    onProgreso?.(0);
    xhr.send(archivo);
  });
}

/** "No poseo este documento" (novedad para el responsable SST). */
export function noPoseeDocumento(requisito: string, motivo: string): Promise<ApiResult<DocumentosContratista>> {
  return pedir(API_CONTRATISTAS.noPosee(requisito), json('POST', motivo.trim() ? { motivo: motivo.trim() } : {}), isDocumentosContratista);
}

/** PDF de vista previa (no se guarda). Hasta 30 s: el servidor arma el PDF con la firma. */
export function vistaPreviaFormato(api: ApiRecorrido, actividadId: string, payload: VistaPreviaFormatoPayload): Promise<ApiResult<Blob>> {
  return pedir(api.formatoVistaPrevia(actividadId), json('POST', payload), esBlob, { leer: 'blob', timeoutMs: 30_000 });
}
