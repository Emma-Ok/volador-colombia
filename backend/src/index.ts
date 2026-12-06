import { createApp } from './app.ts';
import { crearClienteAuth, getSupabase } from './db/supabase.ts';
import { cargarImagenRemota } from './lib/imagenes.ts';
import { createSupabaseRepositories } from './repositories/supabaseRepositories.ts';
import { crearNotificadorCorreo } from './services/formatosService.ts';
import { createServices } from './services/index.ts';

/**
 * Worker `volador-api`. Sin URL pública (`workers_dev: false`): lo invoca el Worker del frontend por el
 * Service Binding `API`, que le reenvía `/api/*` con método, headers, cookies y cuerpo.
 */
const app = createApp((env) =>
  createServices(createSupabaseRepositories(getSupabase(env), (almacen) => crearClienteAuth(env, almacen)), {
    publicSiteUrl: env.PUBLIC_SITE_URL,
    claveHmacLogin: env.SUPABASE_SERVICE_ROLE_KEY,
    cargarImagen: cargarImagenRemota,
    notificador: crearNotificadorCorreo(env.EMAIL_ENABLED === 'true'),
  }),
);

export default app;
