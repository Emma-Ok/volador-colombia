import type { EstadoVideo } from '@volador/shared/reglas';
import { z } from 'zod';
import { AppError } from '../../lib/errors.ts';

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
  crearSubida(input: { readonly maxDuracionSeg: number; readonly nombre: string }): Promise<{ readonly uploadUrl: string; readonly uid: string }>;
  /** `null` si el video no existe en la cuenta. */
  detalle(uid: string): Promise<DetalleStream | null>;
}

const API = 'https://api.cloudflare.com/client/v4/accounts';

const SubidaSchema = z.object({
  success: z.literal(true),
  result: z.object({ uploadURL: z.url(), uid: z.string().regex(/^[a-f0-9]{32}$/) }),
});

const DetalleSchema = z.object({
  success: z.literal(true),
  result: z.object({
    readyToStream: z.boolean().optional(),
    duration: z.number().optional(),
    thumbnail: z.string().optional(),
    status: z.object({ state: z.string() }).optional(),
  }),
});

const noDisponible = () => new AppError(502, 'stream_no_disponible', 'Cloudflare Stream no respondió. Intenta de nuevo en unos minutos.');

/** `pendingupload` → subiendo; `downloading | queued | inprogress` → procesando; `ready` → listo; `error`. */
export function estadoDeStream(state: string | undefined, listo: boolean): EstadoVideo {
  if (listo || state === 'ready') return 'listo';
  if (state === 'error') return 'error';
  if (state === 'pendingupload' || state === undefined) return 'subiendo';
  return 'procesando';
}

/** `null` si faltan los secretos ("Stream pendiente de configurar"). */
export function crearStreamCloudflare(
  accountId: string | undefined,
  token: string | undefined,
  fetcher: typeof fetch = fetch,
): StreamCliente | null {
  const cuenta = accountId?.trim();
  const clave = token?.trim();
  if (!cuenta || !clave) return null;
  const base = `${API}/${encodeURIComponent(cuenta)}/stream`;
  const cabeceras = { authorization: `Bearer ${clave}`, 'content-type': 'application/json' };

  async function llamar(url: string, init: RequestInit): Promise<Response> {
    try {
      return await fetcher(url, { ...init, headers: cabeceras });
    } catch {
      throw noDisponible();
    }
  }

  return {
    async crearSubida({ maxDuracionSeg, nombre }) {
      const res = await llamar(`${base}/direct_upload`, {
        method: 'POST',
        body: JSON.stringify({ maxDurationSeconds: maxDuracionSeg, meta: { name: nombre } }),
      });
      const datos = SubidaSchema.safeParse(await res.json().catch(() => null));
      if (!res.ok || !datos.success) {
        // Sin el cuerpo: puede traer datos de la cuenta.
        console.error(`[stream] direct_upload respondió ${res.status}`);
        throw noDisponible();
      }
      return { uploadUrl: datos.data.result.uploadURL, uid: datos.data.result.uid };
    },

    async detalle(uid) {
      const res = await llamar(`${base}/${encodeURIComponent(uid)}`, { method: 'GET' });
      if (res.status === 404) return null;
      const datos = DetalleSchema.safeParse(await res.json().catch(() => null));
      if (!res.ok || !datos.success) {
        console.error(`[stream] detalle respondió ${res.status}`);
        throw noDisponible();
      }
      const r = datos.data.result;
      const estado = estadoDeStream(r.status?.state, r.readyToStream === true);
      const duracionSeg = r.duration !== undefined && r.duration > 0 ? Math.ceil(r.duration) : null;
      return {
        // Listo sin duración aún: se sigue considerando en proceso (el seguimiento necesita la duración).
        estado: estado === 'listo' && duracionSeg === null ? 'procesando' : estado,
        duracionSeg,
        miniaturaUrl: r.thumbnail?.startsWith('https://') ? r.thumbnail : null,
      };
    },
  };
}
