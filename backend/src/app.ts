import { routePath } from 'hono/route';
import type { ApiError } from '@volador/shared';
import { Hono, type Context, type Next } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { contextStorage, tryGetContext } from 'hono/context-storage';
import { requestId } from 'hono/request-id';
import type { AppEnv } from './env.ts';
import { AppError, errores } from './dominio/errores.ts';
import { configurarLog, describirError, log } from './lib/log.ts';
import { configurarMetricas, nuevasMetricas } from './lib/metricas.ts';
import { responderError } from './http/respuestas.ts';
import { adminRoutes } from './http/rutas/admin.ts';
import { contratistasRoutes, RUTA_SUBIDA } from './http/rutas/contratistas.ts';
import { recorridoRoutes } from './http/rutas/recorrido.ts';
import { publicoRoutes } from './http/rutas/publico.ts';
import { reportesRoutes, RUTA_FOTO_REPORTE } from './http/rutas/reportes.ts';
import { sstRoutes } from './http/rutas/sst.ts';
import type { Services } from './aplicacion/index.ts';

/**
 * Aplicación Hono. `servicesFor` construye los servicios de cada petición: Supabase en el Worker
 * (`index.ts`), dobles en memoria en las pruebas.
 */
export function createApp(servicesFor: (env: AppEnv['Bindings']) => Services): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  // `X-Request-Id` (el que traiga la petición o uno nuevo): va en la respuesta y en cada log de la petición.
  app.use('*', requestId());
  // Contexto de la petición disponible para el logger (requestId en cada línea, sin pasarlo de mano en mano).
  app.use('*', contextStorage());
  configurarLog({ requestId: () => tryGetContext<AppEnv>()?.var.requestId });
  configurarMetricas(() => tryGetContext<AppEnv>()?.var.metricas);
  app.use('*', registrarPeticion);
  app.use('*', async (c, next) => {
    c.set('services', servicesFor(c.env));
    await next();
    // Respuestas personales: nunca en caché (navegador, CDN ni Worker del frontend).
    c.header('Cache-Control', 'no-store');
  });

  // Cuerpos de más de 2 MB (la importación CSV admite 1 MB de texto) se rechazan antes de leerlos. La subida de
  // documentos del contratista (10 MB) y la foto de un reporte (5 MB) tienen su propio límite en su ruta.
  const limiteGeneral = bodyLimit({
    maxSize: 2 * 1024 * 1024,
    onError: (c) => c.json<ApiError>({ codigo: 'cuerpo_demasiado_grande', mensaje: 'La solicitud es demasiado grande.' }, 413),
  });
  const tieneLimitePropio = (ruta: string) => RUTA_SUBIDA.test(ruta) || RUTA_FOTO_REPORTE.test(ruta);
  app.use('/api/*', (c, next) => (c.req.method === 'POST' && tieneLimitePropio(c.req.path) ? next() : limiteGeneral(c, next)));

  // Salud (prueba de humo del despliegue): sin sesión ni BD; no revela versión ni ambiente.
  app.get('/api/salud', (c) => c.json({ ok: true }));
  app.route('/api/sst', sstRoutes);
  app.route('/api/contratistas', contratistasRoutes);
  app.route('/api/induccion', recorridoRoutes('induccion'));
  app.route('/api/reportes', reportesRoutes);
  app.route('/api/publico', publicoRoutes);
  app.route('/api/admin', adminRoutes);

  app.notFound((c) => c.json<ApiError>({ codigo: 'no_encontrado', mensaje: 'Recurso no encontrado.' }, 404));
  app.onError(manejarError);

  return app;
}

/** Una línea `peticion` por petición: ruta (como patrón), estado, duración, consultas a Supabase y uso de la caché. */
async function registrarPeticion(c: Context<AppEnv>, next: Next): Promise<void> {
  const metricas = nuevasMetricas();
  c.set('metricas', metricas);
  const inicio = Date.now();
  await next();
  log.info('peticion', {
    requestId: c.get('requestId'),
    metodo: c.req.method,
    ruta: routePath(c, -1),
    estado: c.res.status,
    duracionMs: Date.now() - inicio,
    ...metricas,
  });
}

/**
 * Único punto donde un error se vuelve respuesta: `AppError` → su estado y `{ codigo, mensaje }`; cualquier otro →
 * 500 `error_interno` (sin detalles al cliente) y una línea de log con el `requestId`.
 */
export function manejarError(err: Error, c: Context<AppEnv>): Response {
  if (err instanceof AppError) return responderError(c, err);
  // La ruta como patrón (`/api/admin/trabajadores/:id`): la URL real puede llevar códigos o tokens.
  log.error('error_no_controlado', {
    ...describirError(err),
    requestId: c.get('requestId'),
    metodo: c.req.method,
    ruta: routePath(c),
  });
  return responderError(c, errores.baseDeDatos());
}
