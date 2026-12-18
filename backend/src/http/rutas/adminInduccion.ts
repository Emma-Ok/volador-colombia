import { Hono } from 'hono';
import type { AppEnv } from '../../env.ts';
import { errores } from '../../dominio/errores.ts';
import { requireAdmin } from '../middleware/admin.ts';
import { responderDescarga } from '../respuestas.ts';
import { idDe } from '../validacion.ts';

/**
 * Panel de la inducción de trabajadores y contratistas (0041), bajo `/api/admin/induccion`. El texto de las
 * respuestas de peligros y su exportación son solo del rol `sst` (lo verifica el servicio).
 */
export const adminInduccionRoutes = new Hono<AppEnv>()
  .use('*', requireAdmin)

  .get('/resumen', async (c) => c.json(await c.var.services.adminInduccion.resumen(c.var.admin, c.req.query('incluirPrueba') === '1')))

  .get('/peligros.csv', async (c) => {
    const { contenido, nombreArchivo } = await c.var.services.adminInduccion.exportarPeligros(c.var.admin);
    return responderDescarga(c, contenido, 'text/csv; charset=utf-8', nombreArchivo);
  })

  .get('/personas/:id', async (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json(await c.var.services.adminInduccion.persona(c.var.admin, idDe(c.req.param('id'), errores.trabajadorNoEncontrado)));
  })

  .get('/personas/:id/peligros', async (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json(await c.var.services.adminInduccion.peligros(c.var.admin, idDe(c.req.param('id'), errores.trabajadorNoEncontrado)));
  });
