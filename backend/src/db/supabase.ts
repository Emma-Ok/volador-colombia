import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../env.ts';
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
    });
    cached = { url: env.SUPABASE_URL, client };
  }
  return cached.client;
}

/**
 * Cliente NUEVO por llamada, solo para Supabase Auth (código de un solo uso del panel admin). `verifyOtp` deja una
 * sesión de usuario dentro del cliente que lo llama: si fuera el cliente compartido, sus consultas siguientes
 * irían con el JWT de ese usuario (rol `authenticated`, sin privilegios) en lugar de la service role.
 */
export function crearClienteAuth(env: Env): Db {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY (backend/.dev.vars o wrangler secret).');
  }
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
