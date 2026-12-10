import { ActualizarReglasPayloadSchema, FiltrosNotificacionesSchema, SinDatosPayloadSchema } from '@volador/shared';
import { Hono } from 'hono';
import type { AppEnv } from '../../env.ts';
import { erroresNotificaciones } from '../../aplicacion/notificaciones.ts';
import { requireAdmin } from '../middleware/admin.ts';
import { idDe, leerJson, leerQuery } from '../validacion.ts';

const notificacionId = (raw: string) => idDe(raw, erroresNotificaciones.noEncontrada);

/**
 * Notificaciones del panel (`/api/admin/notificaciones`). La bandeja es de cada admin (solo las suyas, cualquier
 * rol); las reglas, solo del rol `sst` (lo verifica el servicio: 403 `solo_responsable_sst`).
 */
export const notificacionesRoutes = new Hono<AppEnv>()
  .use('*', requireAdmin)

  .get('/', async (c) => {
    const filtros = leerQuery(c, FiltrosNotificacionesSchema);
    return c.json(await c.var.services.notificaciones.listar(c.var.admin, filtros));
  })

  .get('/conteo', async (c) => c.json(await c.var.services.notificaciones.conteo(c.var.admin)))

  .post('/leer-todas', async (c) => {
    await leerJson(c, SinDatosPayloadSchema);
    return c.json(await c.var.services.notificaciones.leerTodas(c.var.admin));
  })

  .post('/:id/leer', async (c) => {
    await leerJson(c, SinDatosPayloadSchema);
    return c.json(await c.var.services.notificaciones.leer(c.var.admin, notificacionId(c.req.param('id'))));
  })

  .get('/reglas', async (c) => c.json(await c.var.services.notificaciones.reglas(c.var.admin)))

  .put('/reglas', async (c) => {
    const payload = await leerJson(c, ActualizarReglasPayloadSchema);
    return c.json(await c.var.services.notificaciones.actualizarReglas(c.var.admin, payload));
  });
