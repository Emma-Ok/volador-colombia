import { PlazosPayloadSchema } from '@volador/shared';
import { Hono } from 'hono';
import type { AppEnv } from '../../env.ts';
import { requireAdmin } from '../middleware/admin.ts';
import { leerJson } from '../validacion.ts';

/** Recordatorios, vigencia y reinducción (`/api/admin/plazos`), solo rol `sst` (lo verifica el servicio: 403). */
export const adminPlazosRoutes = new Hono<AppEnv>()
  .use('*', requireAdmin)
  .get('/', async (c) => c.json(await c.var.services.plazos.obtener(c.var.admin)))
  .put('/', async (c) => {
    const plazos = await leerJson(c, PlazosPayloadSchema);
    return c.json(await c.var.services.plazos.guardar(c.var.admin, plazos));
  });
