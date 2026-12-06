import {
  EnviarRespuestasPayloadSchema,
  HeartbeatPayloadSchema,
  IdentificacionPayloadSchema,
  LoginPayloadSchema,
} from '@volador/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env.ts';
import { errores } from '../lib/errors.ts';
import { responderPdf } from '../lib/http.ts';
import { leerJson } from '../lib/validation.ts';
import { borrarCookieSesion, escribirCookieSesion, leerTokenSesion, requireSesion } from '../middleware/auth.ts';

const IdSchema = z.uuid();
/** Abrir un intento no lleva datos, pero se exige un cuerpo JSON (`{}`): misma defensa CSRF que el resto. */
const SinDatosSchema = z.object({}).strict();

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
    const id = IdSchema.safeParse(c.req.param('id'));
    if (!id.success) throw errores.cursoNoEncontrado();
    return c.json(await c.var.services.cursos.obtenerDetalle(c.var.sesion, id.data));
  })

  .post('/progreso', requireSesion, async (c) => {
    const payload = await leerJson(c, HeartbeatPayloadSchema);
    return c.json(await c.var.services.progreso.registrarHeartbeat(c.var.sesion, payload));
  })

  .get('/cursos/:id/estado', requireSesion, async (c) => {
    const id = IdSchema.safeParse(c.req.param('id'));
    if (!id.success) throw errores.cursoNoEncontrado();
    return c.json(await c.var.services.evaluacion.estado(c.var.sesion, id.data));
  })

  .post('/cursos/:id/intentos', requireSesion, async (c) => {
    const id = IdSchema.safeParse(c.req.param('id'));
    if (!id.success) throw errores.cursoNoEncontrado();
    await leerJson(c, SinDatosSchema);
    return c.json(await c.var.services.evaluacion.iniciarIntento(c.var.sesion, id.data));
  })

  .post('/intentos/:id/respuestas', requireSesion, async (c) => {
    const id = IdSchema.safeParse(c.req.param('id'));
    if (!id.success) throw errores.intentoNoEncontrado();
    const payload = await leerJson(c, EnviarRespuestasPayloadSchema);
    return c.json(await c.var.services.evaluacion.enviarRespuestas(c.var.sesion, id.data, payload));
  })

  .get('/peligros/catalogo', requireSesion, async (c) => c.json(await c.var.services.peligros.catalogo()))

  .post('/cursos/:id/peligros', requireSesion, async (c) => {
    const id = IdSchema.safeParse(c.req.param('id'));
    if (!id.success) throw errores.cursoNoEncontrado();
    const payload = await leerJson(c, IdentificacionPayloadSchema);
    return c.json(await c.var.services.peligros.registrar(c.var.sesion, id.data, payload), 201);
  })

  .get('/certificados/:codigo/pdf', requireSesion, async (c) => {
    const pdf = await c.var.services.certificado.pdfDelDueno(c.var.sesion, c.req.param('codigo'));
    return responderPdf(c, pdf, c.req.query('vista') === '1');
  });
