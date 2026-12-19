import {
  CompletarActividadPayloadSchema,
  EnviarFormatoPayloadSchema,
  EnviarRespuestasPayloadSchema,
  HeartbeatPayloadSchema,
  EnvioPeligrosPayloadSchema,
  RegistrarAsistenciaPayload,
  VistaPreviaFormatoPayloadSchema,
  type Audiencia,
} from '@volador/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../../env.ts';
import { errores } from '../../dominio/errores.ts';
import { erroresAvisos } from '../../aplicacion/avisos.ts';
import { origenDe, responderError, responderPdf, responderResultado } from '../respuestas.ts';
import { bandera, codigoCertificado, idDe, leerJson } from '../validacion.ts';
import { requireAudiencia } from '../middleware/auth.ts';

/** Abrir un intento no lleva datos, pero se exige un cuerpo JSON (`{}`): misma defensa CSRF que el resto. */
const SinDatosSchema = z.object({}).strict();

const actividadId = (raw: string | undefined) => idDe(raw, errores.actividadNoEncontrada);
const cursoId = (raw: string | undefined) => idDe(raw, errores.cursoNoEncontrado);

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
        const id = idDe(c.req.param('id'), errores.intentoNoEncontrado);
        const payload = await leerJson(c, EnviarRespuestasPayloadSchema);
        return c.json(await c.var.services.evaluacion.enviarRespuestas(c.var.sesion, id, payload));
      })

      .get('/peligros/catalogo', sesion, async (c) => c.json(await c.var.services.peligros.catalogo()))

      .get('/peligros/datos-persona', sesion, async (c) => c.json(await c.var.services.peligros.datosPersona(c.var.sesion)))

      .post('/cursos/:id/peligros', sesion, async (c) => {
        const id = cursoId(c.req.param('id'));
        const payload = await leerJson(c, EnvioPeligrosPayloadSchema);
        return responderResultado(c, await c.var.services.peligros.registrar(c.var.sesion, id, payload), 201);
      })

      // ── Registro de asistencia del módulo (formulario de la versión de la persona) ──
      .get('/modulos/:id/asistencia', sesion, async (c) => {
        c.header('Cache-Control', 'no-store');
        return c.json(await c.var.services.asistencia.obtener(c.var.sesion, actividadId(c.req.param('id'))));
      })

      .post('/modulos/:id/asistencia', sesion, async (c) => {
        const id = actividadId(c.req.param('id'));
        const payload = await leerJson(c, RegistrarAsistenciaPayload);
        return c.json(await c.var.services.asistencia.registrar(c.var.sesion, id, payload), 201);
      })

      // Plazo de la capacitación de la persona de la sesión (banner del inicio; nunca bloquea).
      .get('/plazo', sesion, async (c) => c.json(await c.var.services.plazoCapacitacion.deSesion(c.var.sesion)))
      // ── Bandeja de avisos (recordatorios y vencimientos): solo los de la persona de la sesión ──
      .get('/avisos', sesion, async (c) => c.json(await c.var.services.avisos.bandeja(c.var.sesion)))

      .post('/avisos/leer-todos', sesion, async (c) => {
        await leerJson(c, SinDatosSchema);
        return c.json(await c.var.services.avisos.leerTodos(c.var.sesion));
      })

      .post('/avisos/:id/leer', sesion, async (c) => {
        const id = idDe(c.req.param('id'), erroresAvisos.noEncontrado);
        await leerJson(c, SinDatosSchema);
        return c.json(await c.var.services.avisos.leer(c.var.sesion, id));
      })

      .get('/certificados/:codigo/pdf', sesion, async (c) => {
        const pdf = await c.var.services.certificado.pdfDelDueno(c.var.sesion, codigoCertificado(c.req.param('codigo')));
        return responderPdf(c, pdf, bandera(c, 'vista'));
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
        return responderPdf(c, pdf, bandera(c, 'vista'));
      })
  );
}
