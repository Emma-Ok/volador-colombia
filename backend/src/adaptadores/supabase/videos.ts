import { ESTADOS_VIDEO } from '@volador/shared';
import { z } from 'zod';
import type { Db } from './cliente.ts';
import { errores } from '../../dominio/errores.ts';
import type { VideoRegistro, VideosRepository } from '../../puertos/contenido.ts';
import { fallo, UNIQUE_VIOLATION } from './comun.ts';
import { describirZod, log } from '../../lib/log.ts';

// ── Videos de Cloudflare Stream (0018) ───────────────────────────────────────────────────────────────────────

const VIDEO_COLUMNAS =
  'id, empresa_id, titulo, stream_uid, estado, duracion_seg, miniatura_url, porcentaje_minimo, origen, created_at' as const;

const VideoRowSchema = z.object({
  id: z.string(),
  empresa_id: z.string(),
  titulo: z.string(),
  stream_uid: z.string(),
  estado: z.enum(ESTADOS_VIDEO),
  duracion_seg: z.number().int().nullable(),
  miniatura_url: z.string().nullable(),
  porcentaje_minimo: z.number().int(),
  origen: z.enum(['subida', 'manual']),
  created_at: z.string(),
});

function toVideo(raw: unknown): VideoRegistro {
  const row = VideoRowSchema.safeParse(raw);
  if (!row.success) {
    log.error('db_forma_inesperada', { origen: 'videos', ...describirZod(row.error) });
    throw errores.baseDeDatos();
  }
  const r = row.data;
  return {
    id: r.id,
    empresaId: r.empresa_id,
    titulo: r.titulo,
    streamUid: r.stream_uid,
    estado: r.estado,
    duracionSeg: r.duracion_seg,
    miniaturaUrl: r.miniatura_url,
    porcentajeMinimo: r.porcentaje_minimo,
    origen: r.origen,
    createdAt: r.created_at,
  };
}

export function videosRepository(db: Db): VideosRepository {
  return {
    async listar(empresaId) {
      const { data, error } = await db
        .from('videos')
        .select(VIDEO_COLUMNAS)
        .eq('empresa_id', empresaId)
        .order('created_at', { ascending: false })
        .limit(500);
      if (error) fallo('videos.listar', error);
      return data.map(toVideo);
    },
    async find(id, empresaId) {
      const { data, error } = await db.from('videos').select(VIDEO_COLUMNAS).eq('id', id).eq('empresa_id', empresaId).maybeSingle();
      if (error) fallo('videos.find', error);
      return data && toVideo(data);
    },
    async crear(v) {
      const { data, error } = await db
        .from('videos')
        .insert({
          empresa_id: v.empresaId,
          titulo: v.titulo,
          stream_uid: v.streamUid,
          estado: v.estado,
          duracion_seg: v.duracionSeg,
          miniatura_url: v.miniaturaUrl,
          porcentaje_minimo: v.porcentajeMinimo,
          origen: v.origen,
          creado_por: v.creadoPor,
        })
        .select(VIDEO_COLUMNAS)
        .single();
      if (error?.code === UNIQUE_VIOLATION) return 'duplicado';
      if (error) fallo('videos.crear', error);
      return toVideo(data);
    },
    async actualizar(id, cambios) {
      const { data, error } = await db
        .from('videos')
        .update({
          ...(cambios.titulo !== undefined ? { titulo: cambios.titulo } : {}),
          ...(cambios.estado !== undefined ? { estado: cambios.estado } : {}),
          ...(cambios.duracionSeg !== undefined ? { duracion_seg: cambios.duracionSeg } : {}),
          ...(cambios.miniaturaUrl !== undefined ? { miniatura_url: cambios.miniaturaUrl } : {}),
          ...(cambios.porcentajeMinimo !== undefined ? { porcentaje_minimo: cambios.porcentajeMinimo } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select(VIDEO_COLUMNAS)
        .single();
      if (error) fallo('videos.actualizar', error);
      return toVideo(data);
    },
    async asignarACurso(cursoId, videoId) {
      const { error } = await db.from('cursos').update({ video_id: videoId }).eq('id', cursoId);
      if (error) fallo('videos.asignarACurso', error);
    },
  };
}
