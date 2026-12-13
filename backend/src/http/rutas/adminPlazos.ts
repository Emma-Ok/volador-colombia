import { ConfigPlazoCapacitacion, PlazosPayloadSchema, SinDatosPayloadSchema } from '@volador/shared';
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
  })
  // Plazo para completar la capacitación (0033): configuración y aplicar a las pendientes, solo `sst` (403).
  .get('/capacitacion', async (c) => c.json(await c.var.services.plazoCapacitacion.obtener(c.var.admin)))
  .put('/capacitacion', async (c) => {
    const config = await leerJson(c, ConfigPlazoCapacitacion);
    return c.json(await c.var.services.plazoCapacitacion.guardar(c.var.admin, config));
  })
  .post('/capacitacion/aplicar', async (c) => {
    await leerJson(c, SinDatosPayloadSchema);
    return c.json(await c.var.services.plazoCapacitacion.aplicarPendientes(c.var.admin));
  })
  // Tarjetas "Plazo por vencer" y "Plazo vencido" del resumen: cualquier admin.
  .get('/capacitacion/resumen', async (c) => c.json(await c.var.services.plazoCapacitacion.resumen(c.var.admin)));
