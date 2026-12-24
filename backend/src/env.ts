import type { SesionTrabajador } from '@volador/shared';
import type { RequestIdVariables } from 'hono/request-id';
import { z } from 'zod';
import type { AdminSesionActiva } from './puertos/admin.ts';
import type { Services } from './aplicacion/index.ts';
import type { Metricas } from './lib/metricas.ts';

/** Bindings del Worker `volador-api` (secretos: `.dev.vars` en local, `wrangler secret put` en producción). */
export interface Env {
  readonly SUPABASE_URL: string;
  readonly SUPABASE_SERVICE_ROLE_KEY: string;
  /** URL pública del portal (sin barra final): el QR del certificado apunta a `${PUBLIC_SITE_URL}/verificar/<codigo>`. */
  readonly PUBLIC_SITE_URL: string;
  /** Interruptor general del correo: sin `"true"` exacto no sale ninguno, aunque estén los secretos de Resend. */
  readonly EMAIL_ENABLED?: string | undefined;
  /** `stream` sirve el video del recorrido de contratistas desde Cloudflare Stream (con `CF_STREAM_VIDEO_ID`). */
  readonly VIDEO_PROVIDER?: string | undefined;
  /** Id (32 hex) del video en Cloudflare Stream. Sin él, el reproductor propio con el video del curso. */
  readonly CF_STREAM_VIDEO_ID?: string | undefined;
  /**
   * Código de cliente de Cloudflare Stream (`customer-…`, no es secreto): el detalle del curso entrega la URL HLS
   * (`https://<código>.cloudflarestream.com/<uid>/manifest/video.m3u8`) para el reproductor propio. Sin él, el iframe.
   */
  readonly PUBLIC_STREAM_CUSTOMER_CODE?: string | undefined;
  /** Cuenta de Cloudflare y token con permiso Stream Edit: el gestor pide URLs de subida directa y el estado. */
  readonly CF_ACCOUNT_ID?: string | undefined;
  readonly CF_STREAM_API_TOKEN?: string | undefined;
  /** Envío del certificado de ingreso por correo (Resend, con `EMAIL_ENABLED`). Sin la clave, solo la descarga. */
  readonly RESEND_API_KEY?: string | undefined;
  /** Remitente de Resend (dominio verificado), p. ej. `Volador Colombia SST <sst@voladorcolombia.co>`. */
  readonly RESEND_FROM?: string | undefined;
}

/**
 * Variables del Worker validadas al arrancar: las obligatorias deben existir y las URL ser URL. Las opcionales
 * conservan su regla actual (un valor que no sirve deja la función apagada, p. ej. un Video ID mal formado).
 */
const Texto = z.string().trim().min(1);
const Opcional = z.string().optional();
export const EnvSchema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_SERVICE_ROLE_KEY: Texto,
  PUBLIC_SITE_URL: z.url(),
  EMAIL_ENABLED: Opcional,
  VIDEO_PROVIDER: Opcional,
  CF_STREAM_VIDEO_ID: Opcional,
  PUBLIC_STREAM_CUSTOMER_CODE: Opcional,
  CF_ACCOUNT_ID: Opcional,
  CF_STREAM_API_TOKEN: Opcional,
  RESEND_API_KEY: Opcional,
  RESEND_FROM: Opcional,
}) satisfies z.ZodType<Env>;

/** Configuración del Worker que no pasó la validación: nombra las variables (nunca sus valores). */
export class ErrorConfiguracion extends Error {
  constructor(readonly variables: readonly string[]) {
    super(`Variables de entorno inválidas o ausentes: ${variables.join(', ')}`);
    this.name = 'ErrorConfiguracion';
  }
}

const validados = new WeakMap<object, Env>();

/**
 * Bindings del Worker validados con `EnvSchema` (una vez por objeto: el isolate reutiliza el mismo `env`). Si
 * falta o sobra algo, `ErrorConfiguracion` → `app.onError` lo registra y responde 500 sin detalles.
 */
export function leerEnv(bindings: Env): Env {
  const previo = validados.get(bindings);
  if (previo) return previo;
  const r = EnvSchema.safeParse(bindings);
  if (!r.success) throw new ErrorConfiguracion([...new Set(r.error.issues.map((i) => String(i.path[0] ?? '?')))]);
  validados.set(bindings, r.data);
  return r.data;
}

export interface AppVariables extends RequestIdVariables {
  /** Servicios de la petición (inyectados por `index.ts`; en pruebas se reemplazan por dobles). */
  services: Services;
  /** Trabajador autenticado (lo fija `requireSesion`). */
  sesion: SesionTrabajador;
  /** Admin autenticado (lo fija `requireAdmin`; cookie `sst_admin`, distinta de la del trabajador). */
  admin: AdminSesionActiva;
  /** Consultas, espera y caché de la petición (log `peticion`). */
  metricas: Metricas;
}

export interface AppEnv {
  Bindings: Env;
  Variables: AppVariables;
}
