import type { ApiError } from '@volador/shared';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { AppEnv } from './env.ts';
import { AppError, errores } from './lib/errors.ts';
import { adminRoutes } from './http/rutas/admin.ts';
import { contratistasRoutes, RUTA_SUBIDA } from './http/rutas/contratistas.ts';
import { publicoRoutes } from './http/rutas/publico.ts';
import { sstRoutes } from './http/rutas/sst.ts';
import type { Services } from './aplicacion/index.ts';

/**
 * Aplicación Hono. `servicesFor` construye los servicios de cada petición: Supabase en el Worker
 * (`index.ts`), dobles en memoria en las pruebas.
 */
export function createApp(servicesFor: (env: AppEnv['Bindings']) => Services): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use('*', async (c, next) => {
    c.set('services', servicesFor(c.env));
    await next();
    // Respuestas personales: nunca en caché (navegador, CDN ni Worker del frontend).
    c.header('Cache-Control', 'no-store');
  });

  // Cuerpos de más de 2 MB (la importación CSV admite 1 MB de texto) se rechazan antes de leerlos. La subida de
  // documentos del contratista tiene su propio límite (10 MB) en su ruta.
  const limiteGeneral = bodyLimit({
    maxSize: 2 * 1024 * 1024,
    onError: (c) =>
      c.json<ApiError>({ error: { code: 'cuerpo_demasiado_grande', message: 'La solicitud es demasiado grande.' } }, 413),
  });
  app.use('/api/*', (c, next) =>
    c.req.method === 'POST' && RUTA_SUBIDA.test(c.req.path) ? next() : limiteGeneral(c, next),
  );

  app.route('/api/sst', sstRoutes);
  app.route('/api/contratistas', contratistasRoutes);
  app.route('/api/publico', publicoRoutes);
  app.route('/api/admin', adminRoutes);

  app.notFound((c) => c.json<ApiError>({ error: { code: 'no_encontrado', message: 'Recurso no encontrado.' } }, 404));

  app.onError((err, c) => {
    if (err instanceof AppError) return c.json(err.toBody(), err.status);
    console.error('[api] error no controlado', err);
    const interno = errores.baseDeDatos();
    return c.json(interno.toBody(), interno.status);
  });

  return app;
}
