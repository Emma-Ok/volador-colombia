import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../../env.ts';
import { medirFetch } from '../../lib/metricas.ts';
import type { Database } from './database.types.ts';

export type Db = SupabaseClient<Database>;

let cached: { readonly url: string; readonly client: Db } | undefined;

/**
 * Cliente con la service role (omite RLS). SOLO existe en este Worker: nunca se expone al navegador.
 * Sin sesión de Supabase Auth (`persistSession: false`): la identidad del trabajador es la cookie propia.
 * Se reutiliza dentro del isolate: el cliente no guarda estado por petición.
 */
export function getSupabase(env: Env): Db {
  if (cached?.url !== env.SUPABASE_URL) {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error('Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY (backend/.dev.vars o wrangler secret).');
    }
    const client = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: medirFetch((entrada, opciones) => fetch(entrada, opciones)) },
    });
    cached = { url: env.SUPABASE_URL, client };
  }
  return cached.client;
}

/** Almacén en memoria de UNA llamada a Supabase Auth (aquí deja supabase-js el verificador PKCE). */
export interface AlmacenAuth {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Clave fija del almacén del cliente PKCE (el verificador queda en `${CLAVE_ALMACEN_AUTH}-code-verifier`). */
export const CLAVE_ALMACEN_AUTH = 'volador-admin-auth';

/**
 * Cliente NUEVO por llamada, solo para Supabase Auth (código y enlace del panel admin). `verifyOtp` y el canje del
 * enlace dejan una sesión de usuario dentro del cliente que los llama: si fuera el cliente compartido, sus
 * consultas siguientes irían con el JWT de ese usuario (rol `authenticated`, sin privilegios) en lugar de la
 * service role.
 *
 * Con `almacen`: flujo PKCE (`flowType: 'pkce'`). El enlace del correo vuelve con `?code=` en la query (nunca
 * tokens en el fragmento `#`) y el verificador queda en `almacen`, de donde el repositorio lo copia a la base.
 */
export function crearClienteAuth(env: Env, almacen?: AlmacenAuth): Db {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY (backend/.dev.vars o wrangler secret).');
  }
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: almacen
      ? {
          flowType: 'pkce',
          // `persistSession` es lo que hace que supabase-js use `storage` (si no, usa uno interno inaccesible).
          persistSession: true,
          storage: almacen,
          storageKey: CLAVE_ALMACEN_AUTH,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        }
      : { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
