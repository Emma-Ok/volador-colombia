import type { EstadoVideo } from '@volador/shared/reglas';

/**
 * Cliente de la API de Cloudflare Stream (solo backend: usa `CF_ACCOUNT_ID` y `CF_STREAM_API_TOKEN`).
 * - Direct creator upload: el backend pide una URL de un solo uso y el navegador sube el archivo directo a Stream
 *   (POST multipart, campo `file`, hasta 200 MB); el archivo nunca pasa por el Worker.
 * - Detalle: estado de codificación, duración y miniatura.
 */
export interface DetalleStream {
  readonly estado: EstadoVideo;
  /** Segundos (redondeados hacia arriba); `null` mientras Stream no la conoce. */
  readonly duracionSeg: number | null;
  readonly miniaturaUrl: string | null;
}

export interface StreamCliente {
  crearSubida(input: {
    readonly maxDuracionSeg: number;
    readonly nombre: string;
  }): Promise<{ readonly uploadUrl: string; readonly uid: string }>;
  /** `null` si el video no existe en la cuenta. `reciente`: sirve una respuesta de hace unos segundos (listas). */
  detalle(uid: string, opciones?: { readonly reciente?: boolean }): Promise<DetalleStream | null>;
}
