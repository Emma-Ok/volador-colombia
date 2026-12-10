import { Hono } from 'hono';
import type { AppEnv } from '../../env.ts';
import { codigoCertificado } from '../validacion.ts';
import { reportesPublicoRoutes } from './reportes.ts';

/**
 * Rutas públicas, SIN sesión (no pasan por `requireSesion`). Montadas en `/api/publico`.
 * Solo exponen lo mínimo: verificar un certificado (la cédula sale enmascarada) y el canal de reportes con su QR.
 */
export const publicoRoutes = new Hono<AppEnv>()
  .get('/certificados/:codigo', async (c) => c.json(await c.var.services.certificado.verificar(codigoCertificado(c.req.param('codigo')))))
  .route('/reportes', reportesPublicoRoutes);
