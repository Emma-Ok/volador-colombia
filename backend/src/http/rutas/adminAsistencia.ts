import { CrearEmpresaOrigenPayload, EditarPreregistroPayload, EmpresaOrigenCambios, RangoAsistencias } from '@volador/shared';
import { Hono } from 'hono';
import type { AppEnv } from '../../env.ts';
import { erroresAsistencia } from '../../dominio/asistencia.ts';
import { errores } from '../../dominio/errores.ts';
import { requireAdmin } from '../middleware/admin.ts';
import { responderDescarga } from '../respuestas.ts';
import { idDe, leerJson, leerQuery } from '../validacion.ts';

/**
 * Asistencias y empresas de origen (0034), montadas en `/api/admin`. Solo el rol `sst` (lo verifica el servicio: 403
 * `solo_responsable_sst`); nunca se guardan en caché (datos personales).
 */
export const adminAsistenciaRoutes = new Hono<AppEnv>()
  .get('/personas/:id/asistencias', requireAdmin, async (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json(await c.var.services.adminAsistencia.dePersona(c.var.admin, idDe(c.req.param('id'), errores.idInvalido)));
  })

  .get('/personas/:id/preregistro', requireAdmin, async (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json(await c.var.services.adminPreregistro.ver(c.var.admin, idDe(c.req.param('id'), errores.idInvalido)));
  })

  .patch('/personas/:id/preregistro', requireAdmin, async (c) => {
    const id = idDe(c.req.param('id'), errores.idInvalido);
    const cambios = await leerJson(c, EditarPreregistroPayload);
    c.header('Cache-Control', 'no-store');
    return c.json(await c.var.services.adminPreregistro.corregir(c.var.admin, id, cambios));
  })

  .get('/modulos/:id/asistencias.csv', requireAdmin, async (c) => {
    const id = idDe(c.req.param('id'), errores.cursoNoEncontrado);
    const { contenido, nombreArchivo } = await c.var.services.adminAsistencia.csvDeModulo(c.var.admin, id, leerQuery(c, RangoAsistencias));
    c.header('Cache-Control', 'no-store');
    return responderDescarga(c, contenido, 'text/csv; charset=utf-8', nombreArchivo);
  })

  .get('/empresas-origen', requireAdmin, async (c) => c.json(await c.var.services.adminAsistencia.empresas(c.var.admin)))

  .post('/empresas-origen', requireAdmin, async (c) => {
    const payload = await leerJson(c, CrearEmpresaOrigenPayload);
    return c.json(await c.var.services.adminAsistencia.crearEmpresa(c.var.admin, payload), 201);
  })

  .patch('/empresas-origen/:id', requireAdmin, async (c) => {
    const id = idDe(c.req.param('id'), erroresAsistencia.empresaNoEncontrada);
    const cambios = await leerJson(c, EmpresaOrigenCambios);
    return c.json(await c.var.services.adminAsistencia.cambiarEmpresa(c.var.admin, id, cambios));
  });
