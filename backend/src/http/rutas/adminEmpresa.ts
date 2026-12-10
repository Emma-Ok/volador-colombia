import { ImagenEmpresaSchema, MarcaEmpresaPayloadSchema } from '@volador/shared';
import { Hono } from 'hono';
import type { AppEnv } from '../../env.ts';
import { erroresMarca } from '../../dominio/marca.ts';
import { requireAdmin } from '../middleware/admin.ts';
import { cabecerasArchivoSubido, responderPdf } from '../respuestas.ts';
import { leerJson, parametro } from '../validacion.ts';

/**
 * Logo, firmas y cargos de los certificados (`/api/admin/empresa`), solo de la empresa del admin y solo para el rol
 * `sst` (lo verifica el servicio: 403 `solo_responsable_sst`). Las imágenes viajan en base64 dentro del JSON: las tres
 * caben en el límite general de 2 MB y se guardan juntas.
 */
export const adminEmpresaRoutes = new Hono<AppEnv>()
  .use('*', requireAdmin)

  .get('/', async (c) => c.json(await c.var.services.adminEmpresa.configuracion(c.var.admin)))

  .put('/', async (c) => {
    const cambios = await leerJson(c, MarcaEmpresaPayloadSchema);
    return c.json(await c.var.services.adminEmpresa.guardar(c.var.admin, cambios));
  })

  .post('/vista-previa', async (c) => {
    const cambios = await leerJson(c, MarcaEmpresaPayloadSchema);
    return responderPdf(c, await c.var.services.adminEmpresa.vistaPrevia(c.var.admin, cambios), true);
  })

  .get('/imagenes/:tipo', async (c) => {
    const clave = parametro(ImagenEmpresaSchema, c.req.param('tipo'), erroresMarca.imagenNoEncontrada);
    const { contenido, tipo } = await c.var.services.adminEmpresa.imagen(c.var.admin, clave);
    return c.body(new Uint8Array(contenido), 200, cabecerasArchivoSubido(tipo, clave, contenido.byteLength));
  });
