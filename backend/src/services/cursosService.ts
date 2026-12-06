import type { CursoDetalle, CursoResumen, SesionTrabajador } from '@volador/shared';
import { errores } from '../lib/errors.ts';
import type { CursosRepository } from '../repositories/types.ts';
import { toProgresoVideo, type ProgresoService } from './progresoService.ts';

export interface CursosServiceDeps {
  readonly cursos: CursosRepository;
  readonly progreso: ProgresoService;
}

export interface CursosService {
  listar(sesion: SesionTrabajador): Promise<readonly CursoResumen[]>;
  obtenerDetalle(sesion: SesionTrabajador, cursoId: string): Promise<CursoDetalle>;
}

export function createCursosService({ cursos, progreso }: CursosServiceDeps): CursosService {
  return {
    async listar(sesion) {
      const activos = await cursos.listActivosDeEmpresa(sesion.empresaId);
      return activos.map(({ id, titulo, subtitulo }) => ({ id, titulo, subtitulo }));
    },

    async obtenerDetalle(sesion, cursoId) {
      const curso = await cursos.findActivoDeEmpresa(cursoId, sesion.empresaId);
      if (!curso) throw errores.cursoNoEncontrado();
      const registro = await progreso.obtenerOIniciar(sesion.trabajadorId, curso);
      return {
        id: curso.id,
        titulo: curso.titulo,
        subtitulo: curso.subtitulo,
        videoUrl: curso.videoUrl,
        duracionSeg: curso.duracionSeg,
        porcentajeMinimo: curso.porcentajeMinimo,
        progreso: toProgresoVideo(registro),
      };
    },
  };
}
