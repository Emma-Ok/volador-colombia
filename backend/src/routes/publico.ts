import { Hono } from 'hono';
import type { AppEnv } from '../env.ts';
import { codigoCertificado } from '../lib/validation.ts';

/**
 * Rutas públicas, SIN sesión (no pasan por `requireSesion`). Montadas en `/api/publico`.
 * Solo exponen lo mínimo para verificar un certificado: la cédula sale enmascarada.
 */
export const publicoRoutes = new Hono<AppEnv>().get('/certificados/:codigo', async (c) =>
  c.json(await c.var.services.certificado.verificar(codigoCertificado(c.req.param('codigo')))),
);
