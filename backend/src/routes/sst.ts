import {
  CompletarActividadPayloadSchema,
  EnviarFormatoPayloadSchema,
  EnviarRespuestasPayloadSchema,
  HeartbeatPayloadSchema,
  IdentificacionPayloadSchema,
  LoginPayloadSchema,
  VistaPreviaFormatoPayloadSchema,
} from '@volador/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env.ts';
import { errores } from '../lib/errors.ts';
import { origenDe, responderPdf } from '../lib/http.ts';
import { codigoCertificado, leerJson } from '../lib/validation.ts';
import { leerTokenAdmin } from '../middleware/admin.ts';
import { borrarCookieSesion, escribirCookieSesion, leerTokenSesion, requireSesion } from '../middleware/auth.ts';

const IdSchema = z.uuid();
/** Abrir un intento no lleva datos, pero se exige un cuerpo JSON (`{}`): misma defensa CSRF que el resto. */
const SinDatosSchema = z.object({}).strict();

function actividadId(raw: string | undefined): string {
  const id = IdSchema.safeParse(raw);
  if (!id.success) throw errores.actividadNoEncontrada();
  return id.data;
}

/** Controladores delgados: validan la entrada, llaman al servicio y responden. Montados en `/api/sst`. */
export const sstRoutes = new Hono<AppEnv>()
  .post('/login', async (c) => {
    const payload = await leerJson(c, LoginPayloadSchema);
    const { token, expiresAt, sesion } = await c.var.services.auth.login(payload, origenDe(c));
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

  /**
   * Saludo del header en todo el portal: siempre 200 (sin sesión, `null`), así las páginas públicas no generan
   * errores 401 en la consola. No expone más que el nombre.
   */
  .get('/cuenta', async (c) => {
    const tokenTrabajador = leerTokenSesion(c);
    const tokenAdmin = leerTokenAdmin(c);
    const [trabajador, admin] = await Promise.all([
      tokenTrabajador ? c.var.services.auth.sesionDesdeToken(tokenTrabajador) : Promise.resolve(null),
      tokenAdmin ? c.var.services.adminAuth.sesionDesdeToken(tokenAdmin) : Promise.resolve(null),
    ]);
    c.header('Cache-Control', 'private, no-store');
    return c.json({
      trabajador: trabajador && { nombre: trabajador.nombre },
      admin: admin && { nombre: admin.nombre },
    });
  })

  .get('/programa', requireSesion, async (c) => c.json(await c.var.services.programa.obtener(c.var.sesion)))

  .post('/actividades/:id/completar', requireSesion, async (c) => {
    const id = IdSchema.safeParse(c.req.param('id'));
    if (!id.success) throw errores.actividadNoEncontrada();
    await leerJson(c, CompletarActividadPayloadSchema);
    return c.json(await c.var.services.programa.completar(c.var.sesion, id.data));
  })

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
    const pdf = await c.var.services.certificado.pdfDelDueno(c.var.sesion, codigoCertificado(c.req.param('codigo')));
    return responderPdf(c, pdf, c.req.query('vista') === '1');
  })

  // ── Formatos digitales (TH-FOR-011, SST-FOR-057) ──
  .get('/formatos/:actividadId', requireSesion, async (c) =>
    c.json(await c.var.services.formatos.obtener(c.var.sesion, actividadId(c.req.param('actividadId')))),
  )

  .post('/formatos/:actividadId/vista-previa', requireSesion, async (c) => {
    const id = actividadId(c.req.param('actividadId'));
    const payload = await leerJson(c, VistaPreviaFormatoPayloadSchema);
    const pdf = await c.var.services.formatos.vistaPrevia(c.var.sesion, id, payload);
    c.header('Cache-Control', 'no-store');
    return responderPdf(c, pdf, true);
  })

  .post('/formatos/:actividadId/enviar', requireSesion, async (c) => {
    const id = actividadId(c.req.param('actividadId'));
    const payload = await leerJson(c, EnviarFormatoPayloadSchema);
    const origen = { ip: origenDe(c), userAgent: c.req.header('user-agent') ?? null };
    return c.json(await c.var.services.formatos.enviar(c.var.sesion, id, payload, origen), 201);
  })

  .get('/formatos/:actividadId/pdf', requireSesion, async (c) => {
    const pdf = await c.var.services.formatos.pdf(c.var.sesion, actividadId(c.req.param('actividadId')));
    c.header('Cache-Control', 'private, no-store');
    return responderPdf(c, pdf, c.req.query('vista') === '1');
  });
