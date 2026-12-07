import type { CursoDetalle, CursoResumen, SesionTrabajador } from '@volador/shared';
import { errores } from '../lib/errors.ts';
import type { CursosRepository } from '../repositories/types.ts';
import type { ProgramaService } from './programaService.ts';
import { toProgresoVideo, type ProgresoService } from './progresoService.ts';

export interface CursosServiceDeps {
  readonly cursos: CursosRepository;
  readonly progreso: ProgresoService;
  /** Aislamiento por audiencia: cada quien ve solo los cursos de su programa. */
  readonly programa: Pick<ProgramaService, 'asegurarCurso'>;
  /** Proveedor del video del recorrido de contratistas (Cloudflare Stream si está configurado). */
  readonly videoContratistas?: VideoProveedor | undefined;
  /** Código de cliente de Stream (`customer-…`): con él se entrega la URL HLS del video. */
  readonly streamCustomerCode?: string | undefined;
}

/** Manifiesto HLS público de un video de Stream (reproductor propio con hls.js o HLS nativo). */
export function urlHlsStream(codigoCliente: string, streamId: string): string {
  return `https://${codigoCliente}.cloudflarestream.com/${streamId}/manifest/video.m3u8`;
}

/** `VIDEO_PROVIDER=stream` + `CF_STREAM_VIDEO_ID`: el video de los contratistas se sirve desde Cloudflare Stream. */
export interface VideoProveedor {
  readonly proveedor: 'stream';
  readonly streamId: string;
}

export interface CursosService {
  listar(sesion: SesionTrabajador): Promise<readonly CursoResumen[]>;
  obtenerDetalle(sesion: SesionTrabajador, cursoId: string): Promise<CursoDetalle>;
}

export function createCursosService({ cursos, progreso, programa, videoContratistas, streamCustomerCode }: CursosServiceDeps): CursosService {
  return {
    async listar(sesion) {
      const activos = await cursos.listActivosDeEmpresa(sesion.empresaId);
      const visibles = await Promise.all(
        activos.map(async (c) => {
          try {
            await programa.asegurarCurso(sesion, c.id);
            return true;
          } catch {
            return false;
          }
        }),
      );
      return activos.filter((_, i) => visibles[i]).map(({ id, titulo, subtitulo }) => ({ id, titulo, subtitulo }));
    },

    async obtenerDetalle(sesion, cursoId) {
      const curso = await cursos.findActivoDeEmpresa(cursoId, sesion.empresaId);
      if (!curso) throw errores.cursoNoEncontrado();
      await programa.asegurarCurso(sesion, curso.id);
      // El video asignado al módulo en el gestor (0018) manda; si no, el de los contratistas por variables de entorno.
      const streamId = curso.streamId ?? (sesion.audiencia === 'contratista' ? (videoContratistas?.streamId ?? null) : null);
      const duracionSeg = curso.duracionSeg;
      if (duracionSeg === null || (curso.videoUrl === null && !streamId)) throw errores.videoNoConfigurado();
      const registro = await progreso.obtenerOIniciar(sesion.trabajadorId, curso);
      return {
        id: curso.id,
        titulo: curso.titulo,
        subtitulo: curso.subtitulo,
        videoUrl: curso.videoUrl,
        streamId,
        hlsUrl: streamId && streamCustomerCode ? urlHlsStream(streamCustomerCode, streamId) : null,
        duracionSeg,
        porcentajeMinimo: curso.porcentajeMinimo,
        progreso: toProgresoVideo(registro),
      };
    },
  };
}
