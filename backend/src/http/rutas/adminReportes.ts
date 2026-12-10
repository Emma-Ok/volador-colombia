import {
  ActualizarCanalPayloadSchema,
  ActualizarCategoriaPayloadSchema,
  ActualizarReportePayloadSchema,
  CrearCategoriaPayloadSchema,
  FiltrosReportesSchema,
  OrdenCategoriasPayloadSchema,
  SinDatosPayloadSchema,
} from '@volador/shared';
import { Hono } from 'hono';
import type { AppEnv } from '../../env.ts';
import { erroresReportes } from '../../dominio/reportes.ts';
import { requireAdmin } from '../middleware/admin.ts';
import { cabecerasArchivoSubido } from '../respuestas.ts';
import { idDe, leerJson, leerQuery, tokenEnlace } from '../validacion.ts';

const reporteId = (raw: string) => idDe(raw, erroresReportes.noEncontrado);
const categoriaId = (raw: string) => idDe(raw, erroresReportes.categoriaNoEncontrada);

/**
 * Reportes de actos y condiciones inseguras en el panel (`/api/admin/reportes`), solo los de la empresa del admin.
 * El rol `consulta` lee; gestionar y configurar es del rol `sst` (lo verifica el servicio: 403
 * `solo_responsable_sst`). Las rutas fijas van antes de `/:id`.
 */
export const adminReportesRoutes = new Hono<AppEnv>()
  .use('*', requireAdmin)

  .get('/', async (c) => c.json(await c.var.services.adminReportes.listar(c.var.admin, leerQuery(c, FiltrosReportesSchema))))

  .get('/configuracion', async (c) => c.json(await c.var.services.adminReportes.configuracion(c.var.admin)))

  .post('/categorias', async (c) => {
    const datos = await leerJson(c, CrearCategoriaPayloadSchema);
    return c.json(await c.var.services.adminReportes.crearCategoria(c.var.admin, datos), 201);
  })

  .put('/categorias/orden', async (c) => {
    const { ids } = await leerJson(c, OrdenCategoriasPayloadSchema);
    return c.json(await c.var.services.adminReportes.ordenarCategorias(c.var.admin, ids));
  })

  .patch('/categorias/:id', async (c) => {
    const id = categoriaId(c.req.param('id'));
    const cambios = await leerJson(c, ActualizarCategoriaPayloadSchema);
    return c.json(await c.var.services.adminReportes.actualizarCategoria(c.var.admin, id, cambios));
  })

  .put('/canal', async (c) => {
    const payload = await leerJson(c, ActualizarCanalPayloadSchema);
    return c.json(await c.var.services.adminReportes.actualizarCanal(c.var.admin, payload));
  })

  /** La foto con el enlace firmado (`?t=`, 60 s, atado a este admin). */
  .get('/foto', async (c) => {
    const { contenido, tipo } = await c.var.services.adminReportes.foto(c.var.admin, tokenEnlace(c));
    return c.body(new Uint8Array(contenido), 200, cabecerasArchivoSubido(tipo, 'foto-reporte', contenido.byteLength));
  })

  .get('/:id', async (c) => c.json(await c.var.services.adminReportes.detalle(c.var.admin, reporteId(c.req.param('id')))))

  .patch('/:id', async (c) => {
    const id = reporteId(c.req.param('id'));
    const cambio = await leerJson(c, ActualizarReportePayloadSchema);
    return c.json(await c.var.services.adminReportes.actualizar(c.var.admin, id, cambio));
  })

  .post('/:id/foto/enlace', async (c) => {
    const id = reporteId(c.req.param('id'));
    await leerJson(c, SinDatosPayloadSchema);
    return c.json(await c.var.services.adminReportes.enlaceFoto(c.var.admin, id));
  });
