import {
  AsignarVideoPayloadSchema,
  ConfigEvaluacionSchema,
  MoverPayloadSchema,
  PreguntaPayloadSchema,
  SinDatosPayloadSchema,
  SubidaVideoPayloadSchema,
  VideoCambiosSchema,
  VideoManualPayloadSchema,
} from '@volador/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env.ts';
import { errores } from '../lib/errors.ts';
import { leerJson } from '../lib/validation.ts';
import { requireAdmin } from '../middleware/admin.ts';
import { erroresContenido } from '../services/contenidoService.ts';

const IdSchema = z.uuid();

function cursoId(raw: string): string {
  const id = IdSchema.safeParse(raw);
  if (!id.success) throw errores.cursoNoEncontrado();
  return id.data;
}

function videoId(raw: string): string {
  const id = IdSchema.safeParse(raw);
  if (!id.success) throw erroresContenido.videoNoEncontrado();
  return id.data;
}

function preguntaId(raw: string): string {
  const id = IdSchema.safeParse(raw);
  if (!id.success) throw erroresContenido.preguntaNoEncontrada();
  return id.data;
}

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

  // ── Videos (Cloudflare Stream) ────────────────────────────────────────────────────────────────────────────
  .get('/videos', async (c) => c.json(await c.var.services.contenido.listarVideos(c.var.admin)))

  .post('/videos/subida', async (c) => {
    const { titulo } = await leerJson(c, SubidaVideoPayloadSchema);
    return c.json(await c.var.services.contenido.crearSubida(c.var.admin, titulo));
  })

  .post('/videos/manual', async (c) => {
    const payload = await leerJson(c, VideoManualPayloadSchema);
    return c.json(await c.var.services.contenido.registrarManual(c.var.admin, payload));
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
