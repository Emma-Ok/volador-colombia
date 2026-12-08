import type { SesionTrabajador } from '@volador/shared';
import type { RequestIdVariables } from 'hono/request-id';
import type { AdminSesionActiva } from './puertos/admin.ts';
import type { Services } from './aplicacion/index.ts';

/** Bindings del Worker `volador-api` (secretos: `.dev.vars` en local, `wrangler secret put` en producción). */
export interface Env {
  readonly SUPABASE_URL: string;
  readonly SUPABASE_SERVICE_ROLE_KEY: string;
  /** URL pública del portal (sin barra final): el QR del certificado apunta a `${PUBLIC_SITE_URL}/verificar/<codigo>`. */
  readonly PUBLIC_SITE_URL: string;
  /** `"true"` activa el aviso por correo al responsable SST cuando llega un formato (por defecto apagado). */
  readonly EMAIL_ENABLED?: string;
  /** `stream` sirve el video del recorrido de contratistas desde Cloudflare Stream (con `CF_STREAM_VIDEO_ID`). */
  readonly VIDEO_PROVIDER?: string;
  /** Id (32 hex) del video en Cloudflare Stream. Sin él, el reproductor propio con el video del curso. */
  readonly CF_STREAM_VIDEO_ID?: string;
  /**
   * Código de cliente de Cloudflare Stream (`customer-…`, no es secreto): el detalle del curso entrega la URL HLS
   * (`https://<código>.cloudflarestream.com/<uid>/manifest/video.m3u8`) para el reproductor propio. Sin él, el iframe.
   */
  readonly PUBLIC_STREAM_CUSTOMER_CODE?: string;
  /** Cuenta de Cloudflare y token con permiso Stream Edit: el gestor pide URLs de subida directa y el estado. */
  readonly CF_ACCOUNT_ID?: string;
  readonly CF_STREAM_API_TOKEN?: string;
  /** Envío del certificado de ingreso por correo (Resend). Sin la clave, el panel deja solo la descarga. */
  readonly RESEND_API_KEY?: string;
  /** Remitente de Resend (dominio verificado), p. ej. `Volador Colombia SST <sst@voladorcolombia.co>`. */
  readonly RESEND_FROM?: string;
}

export interface AppVariables extends RequestIdVariables {
  /** Servicios de la petición (inyectados por `index.ts`; en pruebas se reemplazan por dobles). */
  services: Services;
  /** Trabajador autenticado (lo fija `requireSesion`). */
  sesion: SesionTrabajador;
  /** Admin autenticado (lo fija `requireAdmin`; cookie `sst_admin`, distinta de la del trabajador). */
  admin: AdminSesionActiva;
}

export interface AppEnv {
  Bindings: Env;
  Variables: AppVariables;
}
