import {
  ActividadCambiosSchema,
  AgregarActividadPayloadSchema,
  AsignarVideoPayloadSchema,
  AUDIENCIAS,
  AyudasFormatoPayloadSchema,
  ConfigEvaluacionSchema,
  FormularioModuloPayload,
  MoverPayloadSchema,
  PreguntaPayloadSchema,
  SinDatosPayloadSchema,
  SubidaVideoPayloadSchema,
  VideoCambiosSchema,
  VideoManualPayloadSchema,
} from '@volador/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../../env.ts';
import { errores } from '../../dominio/errores.ts';
import { responderResultado } from '../respuestas.ts';
import { idDe, leerJson, parametro } from '../validacion.ts';
import { requireAdmin } from '../middleware/admin.ts';
import { erroresContenido } from '../../aplicacion/contenido.ts';

const AudienciaSchema = z.enum(AUDIENCIAS);

const cursoId = (raw: string) => idDe(raw, errores.cursoNoEncontrado);
const videoId = (raw: string) => idDe(raw, erroresContenido.videoNoEncontrado);
const audiencia = (raw: string) => parametro(AudienciaSchema, raw, errores.programaNoEncontrado);
const actividadId = (raw: string) => idDe(raw, erroresContenido.actividadNoEncontrada);
const formatoId = (raw: string) => idDe(raw, erroresContenido.formatoNoEncontrado);
const preguntaId = (raw: string) => idDe(raw, erroresContenido.preguntaNoEncontrada);

/**
 * Gestor de contenido del panel (`/api/admin/contenido`): todo exige la sesión de admin; las escrituras, el rol
 * `sst` (lo verifica el servicio). Las respuestas con claves nunca se guardan en caché.
 */
export const contenidoRoutes = new Hono<AppEnv>()
  .use('*', requireAdmin)
  .use('*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  })

  .get('/evaluaciones', async (c) => c.json(await c.var.services.contenido.listarEvaluaciones(c.var.admin)))

  .get('/evaluaciones/:cursoId', async (c) =>
    c.json(await c.var.services.contenido.evaluacion(c.var.admin, cursoId(c.req.param('cursoId')))),
  )

  .post('/evaluaciones/:cursoId/borrador', async (c) => {
    await leerJson(c, SinDatosPayloadSchema);
    return c.json(await c.var.services.contenido.crearBorrador(c.var.admin, cursoId(c.req.param('cursoId'))));
  })

  .patch('/evaluaciones/:cursoId/borrador', async (c) => {
    const config = await leerJson(c, ConfigEvaluacionSchema);
    return c.json(await c.var.services.contenido.configurar(c.var.admin, cursoId(c.req.param('cursoId')), config));
  })

  .delete('/evaluaciones/:cursoId/borrador', async (c) =>
    c.json(await c.var.services.contenido.descartar(c.var.admin, cursoId(c.req.param('cursoId')))),
  )

  .post('/evaluaciones/:cursoId/borrador/preguntas', async (c) => {
    const pregunta = await leerJson(c, PreguntaPayloadSchema);
    return c.json(await c.var.services.contenido.agregarPregunta(c.var.admin, cursoId(c.req.param('cursoId')), pregunta));
  })

  .patch('/evaluaciones/:cursoId/borrador/preguntas/:preguntaId', async (c) => {
    const pregunta = await leerJson(c, PreguntaPayloadSchema);
    return c.json(
      await c.var.services.contenido.editarPregunta(
        c.var.admin,
        cursoId(c.req.param('cursoId')),
        preguntaId(c.req.param('preguntaId')),
        pregunta,
      ),
    );
  })

  .delete('/evaluaciones/:cursoId/borrador/preguntas/:preguntaId', async (c) =>
    c.json(
      await c.var.services.contenido.quitarPregunta(c.var.admin, cursoId(c.req.param('cursoId')), preguntaId(c.req.param('preguntaId'))),
    ),
  )

  .post('/evaluaciones/:cursoId/borrador/preguntas/:preguntaId/mover', async (c) => {
    const { direccion } = await leerJson(c, MoverPayloadSchema);
    return c.json(
      await c.var.services.contenido.moverPregunta(
        c.var.admin,
        cursoId(c.req.param('cursoId')),
        preguntaId(c.req.param('preguntaId')),
        direccion,
      ),
    );
  })

  .get('/evaluaciones/:cursoId/borrador/vista-previa', async (c) =>
    c.json(await c.var.services.contenido.vistaPrevia(c.var.admin, cursoId(c.req.param('cursoId')))),
  )

  .get('/evaluaciones/:cursoId/borrador/resumen', async (c) =>
    c.json(await c.var.services.contenido.resumen(c.var.admin, cursoId(c.req.param('cursoId')))),
  )

  .post('/evaluaciones/:cursoId/borrador/publicar', async (c) => {
    await leerJson(c, SinDatosPayloadSchema);
    return c.json(await c.var.services.contenido.publicar(c.var.admin, cursoId(c.req.param('cursoId'))));
  })

  // ── Programas (borrador por audiencia) ─────────────────────────────────────────────────────────────────────
  .get('/programas', async (c) => c.json(await c.var.services.contenidoProgramas.listar(c.var.admin)))

  .get('/programas/:audiencia', async (c) =>
    c.json(await c.var.services.contenidoProgramas.detalle(c.var.admin, audiencia(c.req.param('audiencia')))),
  )

  .post('/programas/:audiencia/borrador', async (c) => {
    await leerJson(c, SinDatosPayloadSchema);
    return c.json(await c.var.services.contenidoProgramas.crearBorrador(c.var.admin, audiencia(c.req.param('audiencia'))));
  })

  .delete('/programas/:audiencia/borrador', async (c) =>
    c.json(await c.var.services.contenidoProgramas.descartar(c.var.admin, audiencia(c.req.param('audiencia')))),
  )

  .post('/programas/:audiencia/borrador/actividades', async (c) => {
    const payload = await leerJson(c, AgregarActividadPayloadSchema);
    return responderResultado(
      c,
      await c.var.services.contenidoProgramas.agregarActividad(c.var.admin, audiencia(c.req.param('audiencia')), payload),
    );
  })

  .patch('/programas/:audiencia/borrador/actividades/:actividadId', async (c) => {
    const cambios = await leerJson(c, ActividadCambiosSchema);
    return c.json(
      await c.var.services.contenidoProgramas.editarActividad(
        c.var.admin,
        audiencia(c.req.param('audiencia')),
        actividadId(c.req.param('actividadId')),
        cambios,
      ),
    );
  })

  .delete('/programas/:audiencia/borrador/actividades/:actividadId', async (c) =>
    c.json(
      await c.var.services.contenidoProgramas.quitarActividad(
        c.var.admin,
        audiencia(c.req.param('audiencia')),
        actividadId(c.req.param('actividadId')),
      ),
    ),
  )

  .post('/programas/:audiencia/borrador/actividades/:actividadId/mover', async (c) => {
    const { direccion } = await leerJson(c, MoverPayloadSchema);
    return c.json(
      await c.var.services.contenidoProgramas.moverActividad(
        c.var.admin,
        audiencia(c.req.param('audiencia')),
        actividadId(c.req.param('actividadId')),
        direccion,
      ),
    );
  })

  .put('/programas/:audiencia/borrador/actividades/:actividadId/formulario-asistencia', async (c) => {
    const { formulario } = await leerJson(c, FormularioModuloPayload);
    return c.json(
      await c.var.services.contenidoFormulario.guardar(
        c.var.admin,
        audiencia(c.req.param('audiencia')),
        actividadId(c.req.param('actividadId')),
        formulario,
      ),
    );
  })

  .get('/programas/:audiencia/borrador/resumen', async (c) =>
    c.json(await c.var.services.contenidoProgramas.resumen(c.var.admin, audiencia(c.req.param('audiencia')))),
  )

  .post('/programas/:audiencia/borrador/publicar', async (c) => {
    await leerJson(c, SinDatosPayloadSchema);
    return c.json(await c.var.services.contenidoProgramas.publicar(c.var.admin, audiencia(c.req.param('audiencia'))));
  })

  // Inscribe en la versión publicada a las personas vigentes (solo la inducción). Sin cuerpo: `{}`.
  .post('/programas/:audiencia/asignar', async (c) => {
    await leerJson(c, SinDatosPayloadSchema);
    return c.json(await c.var.services.contenidoProgramas.asignarAActivos(c.var.admin, audiencia(c.req.param('audiencia'))));
  })

  .patch('/formatos/:formatoId/ayudas', async (c) => {
    const payload = await leerJson(c, AyudasFormatoPayloadSchema);
    return c.json(await c.var.services.contenidoProgramas.editarAyudas(c.var.admin, formatoId(c.req.param('formatoId')), payload));
  })

  // ── Videos (Cloudflare Stream) ────────────────────────────────────────────────────────────────────────────
  .get('/videos', async (c) => c.json(await c.var.services.contenido.listarVideos(c.var.admin)))

  .post('/videos/subida', async (c) => {
    const { titulo } = await leerJson(c, SubidaVideoPayloadSchema);
    return responderResultado(c, await c.var.services.contenido.crearSubida(c.var.admin, titulo));
  })

  .post('/videos/manual', async (c) => {
    const payload = await leerJson(c, VideoManualPayloadSchema);
    return responderResultado(c, await c.var.services.contenido.registrarManual(c.var.admin, payload));
  })

  .patch('/videos/:videoId', async (c) => {
    const cambios = await leerJson(c, VideoCambiosSchema);
    return c.json(await c.var.services.contenido.editarVideo(c.var.admin, videoId(c.req.param('videoId')), cambios));
  })

  .post('/videos/:videoId/actualizar', async (c) => {
    await leerJson(c, SinDatosPayloadSchema);
    return c.json(await c.var.services.contenido.refrescarVideo(c.var.admin, videoId(c.req.param('videoId'))));
  })

  .put('/modulos/:cursoId/video', async (c) => {
    const { videoId: id } = await leerJson(c, AsignarVideoPayloadSchema);
    return c.json(await c.var.services.contenido.asignarVideo(c.var.admin, cursoId(c.req.param('cursoId')), id));
  });
