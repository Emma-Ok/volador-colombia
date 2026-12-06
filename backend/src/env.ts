import type { SesionTrabajador } from '@volador/shared';
import type { AdminSesionActiva } from './repositories/types.ts';
import type { Services } from './services/index.ts';

/** Bindings del Worker `volador-api` (secretos: `.dev.vars` en local, `wrangler secret put` en producción). */
export interface Env {
  readonly SUPABASE_URL: string;
  readonly SUPABASE_SERVICE_ROLE_KEY: string;
  /** URL pública del portal (sin barra final): el QR del certificado apunta a `${PUBLIC_SITE_URL}/verificar/<codigo>`. */
  readonly PUBLIC_SITE_URL: string;
  /** `"true"` activa el aviso por correo al responsable SST cuando llega un formato (por defecto apagado). */
  readonly EMAIL_ENABLED?: string;
}

export interface AppVariables {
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
