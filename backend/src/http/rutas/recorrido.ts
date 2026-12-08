import {
  CompletarActividadPayloadSchema,
  EnviarFormatoPayloadSchema,
  EnviarRespuestasPayloadSchema,
  HeartbeatPayloadSchema,
  IdentificacionPayloadSchema,
  VistaPreviaFormatoPayloadSchema,
  type Audiencia,
} from '@volador/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../../env.ts';
import { errores } from '../../dominio/errores.ts';
import { origenDe, responderError, responderPdf, responderResultado } from '../respuestas.ts';
import { codigoCertificado, leerJson } from '../validacion.ts';
import { requireAudiencia } from '../middleware/auth.ts';

const IdSchema = z.uuid();
/** Abrir un intento no lleva datos, pero se exige un cuerpo JSON (`{}`): misma defensa CSRF que el resto. */
const SinDatosSchema = z.object({}).strict();

export function idValido(raw: string | undefined, error: () => Error): string {
  const id = IdSchema.safeParse(raw);
  if (!id.success) throw error();
  return id.data;
}

const actividadId = (raw: string | undefined) => idValido(raw, errores.actividadNoEncontrada);
const cursoId = (raw: string | undefined) => idValido(raw, errores.cursoNoEncontrado);

/**
 * Rutas del recorrido (programa, video, evaluación, peligros, formatos y certificado), iguales para las dos
 * audiencias. Cada ruta exige la sesión de ESA audiencia (`requireAudiencia`): montadas en `/api/sst` solo
 * responden a trabajadores y en `/api/contratistas`, solo a contratistas. Los servicios además resuelven el
 * programa de la audiencia de la sesión (otro programa → 404).
 */
export function recorridoRoutes(audiencia: Audiencia) {
  const sesion = requireAudiencia(audiencia);
  return (
    new Hono<AppEnv>()
      .get('/programa', sesion, async (c) => c.json(await c.var.services.programa.obtener(c.var.sesion)))

      .post('/actividades/:id/completar', sesion, async (c) => {
        const id = actividadId(c.req.param('id'));
        await leerJson(c, CompletarActividadPayloadSchema);
        return c.json(await c.var.services.programa.completar(c.var.sesion, id));
      })

      .get('/cursos/:id', sesion, async (c) => c.json(await c.var.services.cursos.obtenerDetalle(c.var.sesion, cursoId(c.req.param('id')))))

      .post('/progreso', sesion, async (c) => {
        const payload = await leerJson(c, HeartbeatPayloadSchema);
        return c.json(await c.var.services.progreso.registrarHeartbeat(c.var.sesion, payload));
      })

      .post('/cursos/:id/intentos', sesion, async (c) => {
        const id = cursoId(c.req.param('id'));
        await leerJson(c, SinDatosSchema);
        return c.json(await c.var.services.evaluacion.iniciarIntento(c.var.sesion, id));
      })

      .post('/intentos/:id/respuestas', sesion, async (c) => {
        const id = idValido(c.req.param('id'), errores.intentoNoEncontrado);
        const payload = await leerJson(c, EnviarRespuestasPayloadSchema);
        return c.json(await c.var.services.evaluacion.enviarRespuestas(c.var.sesion, id, payload));
      })

      .get('/peligros/catalogo', sesion, async (c) => c.json(await c.var.services.peligros.catalogo()))

      .post('/cursos/:id/peligros', sesion, async (c) => {
        const id = cursoId(c.req.param('id'));
        const payload = await leerJson(c, IdentificacionPayloadSchema);
        return responderResultado(c, await c.var.services.peligros.registrar(c.var.sesion, id, payload), 201);
      })

      .get('/certificados/:codigo/pdf', sesion, async (c) => {
        const pdf = await c.var.services.certificado.pdfDelDueno(c.var.sesion, codigoCertificado(c.req.param('codigo')));
        return responderPdf(c, pdf, c.req.query('vista') === '1');
      })

      // ── Formatos digitales ──
      .get('/formatos/:actividadId', sesion, async (c) =>
        c.json(await c.var.services.formatos.obtener(c.var.sesion, actividadId(c.req.param('actividadId')))),
      )

      .post('/formatos/:actividadId/vista-previa', sesion, async (c) => {
        const id = actividadId(c.req.param('actividadId'));
        const payload = await leerJson(c, VistaPreviaFormatoPayloadSchema);
        const pdf = await c.var.services.formatos.vistaPrevia(c.var.sesion, id, payload);
        if (!pdf.ok) return responderError(c, pdf.error);
        c.header('Cache-Control', 'no-store');
        return responderPdf(c, pdf.valor, true);
      })

      .post('/formatos/:actividadId/enviar', sesion, async (c) => {
        const id = actividadId(c.req.param('actividadId'));
        const payload = await leerJson(c, EnviarFormatoPayloadSchema);
        const origen = { ip: origenDe(c), userAgent: c.req.header('user-agent') ?? null };
        return responderResultado(c, await c.var.services.formatos.enviar(c.var.sesion, id, payload, origen), 201);
      })

      .get('/formatos/:actividadId/pdf', sesion, async (c) => {
        const pdf = await c.var.services.formatos.pdf(c.var.sesion, actividadId(c.req.param('actividadId')));
        c.header('Cache-Control', 'private, no-store');
        return responderPdf(c, pdf, c.req.query('vista') === '1');
      })
  );
}
