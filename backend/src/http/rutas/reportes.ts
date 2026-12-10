import {
  ClaveIdempotenciaSchema,
  CrearReportePayloadSchema,
  LIMITES_REPORTE,
  REGLAS_DOCUMENTOS,
  TIPOS_FOTO_REPORTE,
} from '@volador/shared';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import type { AppEnv } from '../../env.ts';
import type { OrigenCanal } from '../../aplicacion/reportes.ts';
import { erroresReportes } from '../../dominio/reportes.ts';
import { leerTokenSesion, requireSesion } from '../middleware/auth.ts';
import { idDe, leerJson } from '../validacion.ts';

/** Ruta de la foto (fuera del límite general de 2 MB: tiene el suyo de 5 MB). */
export const RUTA_FOTO_REPORTE = /^\/api\/reportes\/[0-9a-f-]+\/foto$/i;

const TipoFotoSchema = z.enum(TIPOS_FOTO_REPORTE);
/** Código de empresa de la query (`?empresa=`): uno mal formado se ignora, como si no viniera. */
const CodigoEmpresaSchema = z.string().trim().min(1).max(40);

/** Cabecera `Idempotency-Key` (opcional): un UUID por envío, el mismo en cada reintento. */
function claveDe(c: Context<AppEnv>): string | null {
  const raw = c.req.header(REGLAS_DOCUMENTOS.cabeceraIdempotencia);
  if (raw === undefined) return null;
  const clave = ClaveIdempotenciaSchema.safeParse(raw.toLowerCase());
  if (!clave.success) throw erroresReportes.claveInvalida();
  return clave.data;
}

/**
 * Reportes de actos y condiciones inseguras, montados en `/api/reportes`. Cualquier persona con sesión del portal
 * (trabajador o contratista) reporta y ve solo los suyos.
 */
export const reportesRoutes = new Hono<AppEnv>()
  .use('*', requireSesion)

  .get('/formulario', async (c) => c.json(await c.var.services.reportes.formulario(c.var.sesion)))

  .get('/mios', async (c) => c.json(await c.var.services.reportes.mios(c.var.sesion)))

  .post('/', async (c) => {
    const clave = claveDe(c);
    const payload = await leerJson(c, CrearReportePayloadSchema);
    return c.json(await c.var.services.reportes.crear(c.var.sesion, payload, clave), 201);
  })

  /**
   * Cuerpo = la imagen (no multipart), con su `Content-Type`: un formulario de otro sitio no puede enviarla así
   * (defensa CSRF, igual que exigir JSON). El tipo real se comprueba por los primeros bytes.
   */
  .post(
    '/:id/foto',
    bodyLimit({
      maxSize: LIMITES_REPORTE.fotoMaxBytes,
      onError: () => {
        throw erroresReportes.fotoDemasiadoGrande();
      },
    }),
    async (c) => {
      const id = idDe(c.req.param('id'), erroresReportes.noEncontrado);
      const tipo = c.req.header('content-type') ?? '';
      if (!TipoFotoSchema.safeParse(tipo.split(';')[0]?.trim().toLowerCase()).success) throw erroresReportes.fotoTipoInvalido();
      const clave = claveDe(c);
      const contenido = new Uint8Array(await c.req.arrayBuffer());
      return c.json(await c.var.services.reportes.subirFoto(c.var.sesion, id, { contenido, tipoDeclarado: tipo, clave }));
    },
  );

/** Empresa del canal: `?empresa=`, la sesión del portal si la hay, o la única registrada (lo resuelve el servicio). */
async function origenCanal(c: Context<AppEnv>): Promise<OrigenCanal> {
  const codigo = CodigoEmpresaSchema.safeParse(c.req.query('empresa'));
  const token = leerTokenSesion(c);
  return { codigo: codigo.success ? codigo.data : null, sesion: token ? await c.var.services.auth.sesionDesdeToken(token) : null };
}

/**
 * Canal de reporte, SIN sesión, montado en `/api/publico/reportes`: a dónde lleva "Reportar ahora" y el QR para
 * imprimir. El QR usa el origen de esta petición (el proxy del portal la reenvía tal cual): sirve en dev, QA y
 * producción sin configurar ninguna dirección.
 */
export const reportesPublicoRoutes = new Hono<AppEnv>()
  .get('/canal', async (c) => c.json(await c.var.services.reportes.canal(await origenCanal(c))))

  .get('/qr.svg', async (c) => {
    const svg = await c.var.services.reportes.qr(new URL(c.req.url).origin, await origenCanal(c));
    return c.body(svg, 200, { 'Content-Type': 'image/svg+xml', 'X-Content-Type-Options': 'nosniff' });
  });
