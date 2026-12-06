import { HeartbeatPayloadSchema, LoginPayloadSchema } from '@volador/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env.ts';
import { errores } from '../lib/errors.ts';
import { leerJson } from '../lib/validation.ts';
import { borrarCookieSesion, escribirCookieSesion, leerTokenSesion, requireSesion } from '../middleware/auth.ts';

const CursoIdSchema = z.uuid();

/** Controladores delgados: validan la entrada, llaman al servicio y responden. Montados en `/api/sst`. */
export const sstRoutes = new Hono<AppEnv>()
  .post('/login', async (c) => {
    const payload = await leerJson(c, LoginPayloadSchema);
    const { token, expiresAt, sesion } = await c.var.services.auth.login(payload);
    escribirCookieSesion(c, token, expiresAt);
    return c.json(sesion);
  })

  .post('/logout', async (c) => {
    const token = leerTokenSesion(c);
    if (token) await c.var.services.auth.logout(token);
    borrarCookieSesion(c);
    return c.body(null, 204);
  })

  .get('/me', requireSesion, (c) => c.json(c.var.sesion))

  .get('/cursos', requireSesion, async (c) => c.json(await c.var.services.cursos.listar(c.var.sesion)))

  .get('/cursos/:id', requireSesion, async (c) => {
    const id = CursoIdSchema.safeParse(c.req.param('id'));
    if (!id.success) throw errores.cursoNoEncontrado();
    return c.json(await c.var.services.cursos.obtenerDetalle(c.var.sesion, id.data));
  })

  .post('/progreso', requireSesion, async (c) => {
    const payload = await leerJson(c, HeartbeatPayloadSchema);
    return c.json(await c.var.services.progreso.registrarHeartbeat(c.var.sesion, payload));
  })
;
