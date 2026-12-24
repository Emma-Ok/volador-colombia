import { createApp } from './app.ts';
import { crearMemoria } from './adaptadores/cache/memoria.ts';
import { conCache, crearMemoriasContenido, delGestor } from './adaptadores/cache/repositorios.ts';
import { streamConCache, VIDA_DETALLE_MS } from './adaptadores/cache/stream.ts';
import { crearClienteAuth, getSupabase } from './adaptadores/supabase/cliente.ts';
import { crearStreamCloudflare } from './adaptadores/stream/cloudflareStream.ts';
import { createSupabaseRepositories } from './adaptadores/supabase/index.ts';
import { crearCorreoResend } from './adaptadores/resend/correo.ts';
import { crearNotificadorCorreo } from './aplicacion/formatos.ts';
import { leerEnv, type Env } from './env.ts';
import type { DetalleStream } from './puertos/stream.ts';
import type { VideoProveedor } from './aplicacion/cursos.ts';
import { createServices, type Services } from './aplicacion/index.ts';

/**
 * Worker `volador-api`. Sin URL pública (`workers_dev: false`): lo invoca el Worker del frontend por el
 * Service Binding `API`, que le reenvía `/api/*` con método, headers, cookies y cuerpo.
 */
/** `VIDEO_PROVIDER=stream` con un `CF_STREAM_VIDEO_ID` válido; si no, el reproductor propio (placeholder). */
function videoContratistas(env: Env): VideoProveedor | undefined {
  const id = env.CF_STREAM_VIDEO_ID?.trim().toLowerCase() ?? '';
  return env.VIDEO_PROVIDER === 'stream' && /^[a-f0-9]{32}$/.test(id) ? { proveedor: 'stream', streamId: id } : undefined;
}

/** Código de cliente de Stream válido (`customer-` + minúsculas y dígitos) o `undefined`. */
function codigoClienteStream(env: Env): string | undefined {
  const codigo = env.PUBLIC_STREAM_CUSTOMER_CODE?.trim() ?? '';
  return /^customer-[a-z0-9]+$/.test(codigo) ? codigo : undefined;
}

/** Viven lo que viva el isolate y las comparten sus peticiones: solo contenido, nunca datos de una persona. */
const memorias = crearMemoriasContenido();
const memoriaStream = crearMemoria<DetalleStream>({ vidaMs: VIDA_DETALLE_MS, maximo: 100 });

function serviciosDe(bindings: Env, ahora?: () => Date): Services {
  const env = leerEnv(bindings);
  const repos = createSupabaseRepositories(getSupabase(env), (almacen) => crearClienteAuth(env, almacen));
  return createServices(conCache(repos, memorias), {
    reposGestor: delGestor(repos, memorias),
    publicSiteUrl: env.PUBLIC_SITE_URL,
    claveHmacLogin: env.SUPABASE_SERVICE_ROLE_KEY,
    notificador: crearNotificadorCorreo(env.EMAIL_ENABLED === 'true'),
    videoContratistas: videoContratistas(env),
    streamCustomerCode: codigoClienteStream(env),
    correo: crearCorreoResend({ interruptor: env.EMAIL_ENABLED, apiKey: env.RESEND_API_KEY, remitente: env.RESEND_FROM }),
    stream: streamConCache(crearStreamCloudflare(env.CF_ACCOUNT_ID, env.CF_STREAM_API_TOKEN), memoriaStream),
    ...(ahora ? { ahora } : {}),
  });
}

const app = createApp((bindings) => serviciosDe(bindings));

export default {
  fetch: app.fetch,
  /** Cron diario de las 7:00 a. m. de Bogotá (`triggers` de `wrangler.jsonc`). Idempotente: repetirlo no duplica nada. */
  async scheduled(evento, bindings) {
    const { fallidas } = await serviciosDe(bindings, () => new Date(evento.scheduledTime)).tareasDiarias.ejecutar();
    // Cloudflare marca la ejecución como fallida (el detalle ya está en el log).
    if (fallidas > 0) throw new Error('tareas_diarias_incompletas');
  },
} satisfies ExportedHandler<Env>;
