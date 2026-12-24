/** Gestor de videos del contenido (Cloudflare Stream o Video ID a mano): casos de uso de `ContenidoService`. */
import type { VideoAdmin, VideosContenido } from '@volador/shared';
import type { AdminSesionActiva } from '../puertos/admin.ts';
import type { VideoRegistro } from '../puertos/contenido.ts';
import { err, ok } from '../dominio/resultado.ts';
import { erroresContenido, exigirEditor, json } from './contenidoComun.ts';
import { REGLAS_VIDEO } from '@volador/shared/reglas';
import type { ContenidoService, ContextoContenido } from './contenido.ts';

export function aVideoAdmin(
  v: VideoRegistro,
  cursosConVideo: readonly { readonly id: string; readonly videoId: string | null }[],
): VideoAdmin {
  return {
    id: v.id,
    titulo: v.titulo,
    streamUid: v.streamUid,
    estado: v.estado,
    duracionSeg: v.duracionSeg,
    miniaturaUrl: v.miniaturaUrl,
    porcentajeMinimo: v.porcentajeMinimo,
    origen: v.origen,
    createdAt: v.createdAt,
    cursos: cursosConVideo.filter((c) => c.videoId === v.id).map((c) => c.id),
  };
}

const datosVideo = (v: VideoRegistro) =>
  json({ titulo: v.titulo, streamUid: v.streamUid, estado: v.estado, duracionSeg: v.duracionSeg, porcentajeMinimo: v.porcentajeMinimo });

/** Estado del video según Stream (si está configurado); los errores de Stream no bloquean la lista. */
async function sincronizarVideo(ctx: ContextoContenido, v: VideoRegistro): Promise<VideoRegistro> {
  const { stream, videos } = ctx;
  if (!stream || v.estado === 'listo' || v.estado === 'error') return v;
  const d = await stream.detalle(v.streamUid, { reciente: true }).catch(() => {});
  if (d === undefined || d === null) return v;
  if (d.estado === v.estado && d.duracionSeg === v.duracionSeg && d.miniaturaUrl === v.miniaturaUrl) return v;
  return videos.actualizar(v.id, { estado: d.estado, duracionSeg: d.duracionSeg, miniaturaUrl: d.miniaturaUrl });
}

/** Videos de la empresa (con su estado al día) y los módulos que pueden usarlos. */
export async function videosDe(ctx: ContextoContenido, admin: AdminSesionActiva): Promise<VideosContenido> {
  const { videos, cursos, stream } = ctx;
  const [lista, modulos] = await Promise.all([videos.listar(admin.empresaId), cursos.listActivosDeEmpresa(admin.empresaId)]);
  const actuales = await Promise.all(lista.map((v) => sincronizarVideo(ctx, v)));
  return {
    streamConfigurado: stream !== null,
    videos: actuales.map((v) => aVideoAdmin(v, modulos)),
    // Respaldo: sin un video de Stream listo, el curso usa su `video_url` (puede no ser el video real).
    modulos: modulos.map((c) => ({ cursoId: c.id, titulo: c.titulo, videoId: c.videoId, respaldo: c.streamId === null })),
    editable: admin.rol === 'sst',
  };
}

export async function videoDe(ctx: ContextoContenido, admin: AdminSesionActiva, videoId: string): Promise<VideoRegistro> {
  const { videos } = ctx;
  const video = await videos.find(videoId, admin.empresaId);
  if (!video) throw erroresContenido.videoNoEncontrado();
  return video;
}

export function listarVideos(
  ctx: ContextoContenido,
  ...[admin]: Parameters<ContenidoService['listarVideos']>
): ReturnType<ContenidoService['listarVideos']> {
  return videosDe(ctx, admin);
}

export async function crearSubida(
  ctx: ContextoContenido,
  ...[admin, titulo]: Parameters<ContenidoService['crearSubida']>
): ReturnType<ContenidoService['crearSubida']> {
  const { videos, stream, auditar } = ctx;
  exigirEditor(admin);
  if (!stream) throw erroresContenido.streamNoConfigurado();
  const { uploadUrl, uid } = await stream.crearSubida({ maxDuracionSeg: REGLAS_VIDEO.maxDuracionSeg, nombre: titulo });
  const creado = await videos.crear({
    empresaId: admin.empresaId,
    titulo,
    streamUid: uid,
    estado: 'subiendo',
    duracionSeg: null,
    miniaturaUrl: null,
    porcentajeMinimo: REGLAS_VIDEO.porcentajeMinimo.defecto,
    origen: 'subida',
    creadoPor: admin.adminId,
  });
  if (creado === 'duplicado') return err(erroresContenido.videoDuplicado());
  await auditar(admin, {
    accion: 'contenido_video_subida',
    entidad: 'video',
    entidadId: creado.id,
    detalle: { antes: null, despues: datosVideo(creado) },
  });
  // La URL de subida es de un solo uso: no va a la auditoría.
  return ok({ uploadUrl, video: aVideoAdmin(creado, []) });
}

export async function registrarManual(
  ctx: ContextoContenido,
  ...[admin, payload]: Parameters<ContenidoService['registrarManual']>
): ReturnType<ContenidoService['registrarManual']> {
  const { videos, stream, auditar } = ctx;
  exigirEditor(admin);
  let estado: VideoRegistro['estado'] = 'listo';
  let duracionSeg = payload.duracionSeg;
  let miniaturaUrl: string | null = null;
  if (stream) {
    const d = await stream.detalle(payload.streamUid);
    if (!d) throw erroresContenido.videoNoEnStream();
    estado = d.estado;
    duracionSeg = d.duracionSeg ?? payload.duracionSeg;
    miniaturaUrl = d.miniaturaUrl;
  } else if (duracionSeg === null) {
    return err(erroresContenido.duracionRequerida());
  }
  const creado = await videos.crear({
    empresaId: admin.empresaId,
    titulo: payload.titulo,
    streamUid: payload.streamUid,
    estado: estado === 'listo' && duracionSeg === null ? 'procesando' : estado,
    duracionSeg,
    miniaturaUrl,
    porcentajeMinimo: payload.porcentajeMinimo,
    origen: 'manual',
    creadoPor: admin.adminId,
  });
  if (creado === 'duplicado') return err(erroresContenido.videoDuplicado());
  await auditar(admin, {
    accion: 'contenido_video_manual',
    entidad: 'video',
    entidadId: creado.id,
    detalle: { antes: null, despues: datosVideo(creado) },
  });
  return ok(await videosDe(ctx, admin));
}

export async function editarVideo(
  ctx: ContextoContenido,
  ...[admin, videoId, cambios]: Parameters<ContenidoService['editarVideo']>
): ReturnType<ContenidoService['editarVideo']> {
  const { videos, auditar } = ctx;
  exigirEditor(admin);
  const antes = await videoDe(ctx, admin, videoId);
  const despues = await videos.actualizar(antes.id, {
    ...(cambios.titulo !== undefined ? { titulo: cambios.titulo } : {}),
    ...(cambios.porcentajeMinimo !== undefined ? { porcentajeMinimo: cambios.porcentajeMinimo } : {}),
  });
  await auditar(admin, {
    accion: 'contenido_video_editar',
    entidad: 'video',
    entidadId: antes.id,
    detalle: { antes: datosVideo(antes), despues: datosVideo(despues) },
  });
  return videosDe(ctx, admin);
}

export async function refrescarVideo(
  ctx: ContextoContenido,
  ...[admin, videoId]: Parameters<ContenidoService['refrescarVideo']>
): ReturnType<ContenidoService['refrescarVideo']> {
  const { videos, stream, auditar } = ctx;
  exigirEditor(admin);
  if (!stream) throw erroresContenido.streamNoConfigurado();
  const video = await videoDe(ctx, admin, videoId);
  const d = await stream.detalle(video.streamUid);
  if (!d) throw erroresContenido.videoNoEnStream();
  // Un video listo (con duración) no se degrada: si Stream lo reprocesa, los módulos que lo usan no caen al
  // video de respaldo. Solo se actualiza la miniatura.
  const degradaria = video.estado === 'listo' && video.duracionSeg !== null && (d.estado !== 'listo' || d.duracionSeg === null);
  const despues = await videos.actualizar(
    video.id,
    degradaria ? { miniaturaUrl: d.miniaturaUrl } : { estado: d.estado, duracionSeg: d.duracionSeg, miniaturaUrl: d.miniaturaUrl },
  );
  // El estado y la duración cambian el % visto de quienes lo ven: queda el antes y el después.
  if (despues.estado !== video.estado || despues.duracionSeg !== video.duracionSeg) {
    await auditar(admin, {
      accion: 'contenido_video_refrescar',
      entidad: 'video',
      entidadId: video.id,
      detalle: { antes: datosVideo(video), despues: datosVideo(despues) },
    });
  }
  return videosDe(ctx, admin);
}

export async function asignarVideo(
  ctx: ContextoContenido,
  ...[admin, cursoId, videoId]: Parameters<ContenidoService['asignarVideo']>
): ReturnType<ContenidoService['asignarVideo']> {
  const { videos, enProgramaPublicado, auditar, cursoDe } = ctx;
  exigirEditor(admin);
  const curso = await cursoDe(admin, cursoId);
  if (videoId !== null) {
    const video = await videoDe(ctx, admin, videoId);
    if (video.estado !== 'listo' || video.duracionSeg === null) throw erroresContenido.videoNoListo();
  } else if (curso.videoId !== null && (await enProgramaPublicado(admin.empresaId, curso.id))) {
    // Quitarlo haría que el módulo publicado caiga al video de respaldo del curso (p. ej. de 52 s).
    throw erroresContenido.videoEnProgramaPublicado();
  }
  await videos.asignarACurso(curso.id, videoId);
  await auditar(admin, {
    accion: 'contenido_video_asignar',
    entidad: 'curso',
    entidadId: curso.id,
    detalle: { antes: curso.videoId, despues: videoId },
  });
  return videosDe(ctx, admin);
}
