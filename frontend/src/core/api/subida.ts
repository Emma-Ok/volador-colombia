import { fallo, interpretar, type ApiResult, type Guarda } from './cliente';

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
   * `Idempotency-Key` (UUID): la misma en cada reintento del mismo archivo. Si el servidor ya lo guardó (la
   * respuesta se perdió por la señal), responde el estado actual sin crear otro archivo.
   */
  readonly clave?: string;
}

/** El cuerpo de la respuesta como JSON (`null` si viene vacío o no es legible). */
function cuerpoDe(texto: string): unknown {
  try {
    return texto ? (JSON.parse(texto) as unknown) : null;
  } catch {
    return null;
  }
}

/**
 * Sube un archivo: el cuerpo es el archivo con su `Content-Type` (el servidor comprueba el tipo real por los
 * primeros bytes), más las `cabeceras` que pida la ruta.
 *
 * Con XHR (no `fetch`) para informar el avance real de la subida. Sin red → `status: 0` (`sin_red`); sin avance
 * durante `SUBIDA_SIN_AVANCE_MS` o sin respuesta en `SUBIDA_ESPERA_RESPUESTA_MS` → `status: 0` (`tiempo_agotado`);
 * cancelada → `status: 0` (`cancelado`). En los tres casos se puede reintentar con el mismo archivo.
 */
export function subirArchivo<T>(
  url: string,
  archivo: File,
  guarda: Guarda<T>,
  cabeceras: Readonly<Record<string, string>> = {},
  { onProgreso, signal }: Omit<OpcionesSubida, 'clave'> = {},
): Promise<ApiResult<T>> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    let vigilante = 0;
    let terminado = false;
    const terminar = (resultado: ApiResult<T>) => {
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

    xhr.open('POST', url);
    xhr.withCredentials = true;
    xhr.responseType = 'text';
    xhr.setRequestHeader('content-type', archivo.type || 'application/octet-stream');
    for (const [nombre, valor] of Object.entries(cabeceras)) xhr.setRequestHeader(nombre, valor);
    xhr.upload.onprogress = (event) => {
      vigilar(SUBIDA_SIN_AVANCE_MS);
      if (event.lengthComputable && event.total > 0) onProgreso?.(Math.min(1, event.loaded / event.total));
    };
    xhr.upload.onload = () => {
      onProgreso?.(1);
      vigilar(SUBIDA_ESPERA_RESPUESTA_MS);
    };
    xhr.onerror = () => terminar(fallo('sin_red'));
    xhr.onload = () => terminar(interpretar(xhr.status, cuerpoDe(xhr.responseText), guarda));
    vigilar(SUBIDA_SIN_AVANCE_MS);
    onProgreso?.(0);
    xhr.send(archivo);
  });
}
