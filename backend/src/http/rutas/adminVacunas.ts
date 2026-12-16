import { ConfigVacunas } from '@volador/shared';
import { Hono } from 'hono';
import type { AppEnv } from '../../env.ts';
import { requireAdmin } from '../middleware/admin.ts';
import { leerJson } from '../validacion.ts';

/** Esquema de vacunas de los contratistas (`/api/admin/configuracion/vacunas`), solo rol `sst` (403 en el servicio). */
export const adminVacunasRoutes = new Hono<AppEnv>()
  .use('*', requireAdmin)
  .get('/', async (c) => c.json(await c.var.services.vacunas.obtenerConfig(c.var.admin)))
  .put('/', async (c) => {
    const config = await leerJson(c, ConfigVacunas);
    return c.json(await c.var.services.vacunas.guardarConfig(c.var.admin, config));
  });
