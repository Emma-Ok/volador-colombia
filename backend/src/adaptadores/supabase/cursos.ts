import type { Db } from './cliente.ts';
import type { Tables } from './database.types.ts';
import { errores } from '../../dominio/errores.ts';
import type { CambiosProgreso, Curso, CursosRepository, ProgresoRepository, RegistroProgreso } from '../../puertos/cursos.ts';
import type { CicloDe } from './ciclos.ts';
import { fallo } from './comun.ts';
import { log } from '../../lib/log.ts';

const CURSO_COLUMNAS =
  'id, empresa_id, titulo, subtitulo, video_url, duracion_seg, porcentaje_minimo, requiere_peligros, video_id, videos(stream_uid, estado, duracion_seg, porcentaje_minimo)' as const;
const PROGRESO_COLUMNAS = 'id, trabajador_id, curso_id, segundos_vistos, max_posicion, porcentaje, completado_at, updated_at' as const;

type CursoRow = Pick<
  Tables<'cursos'>,
  'id' | 'empresa_id' | 'titulo' | 'subtitulo' | 'video_url' | 'duracion_seg' | 'porcentaje_minimo' | 'requiere_peligros' | 'video_id'
> & { videos: Pick<Tables<'videos'>, 'stream_uid' | 'estado' | 'duracion_seg' | 'porcentaje_minimo'> | null };
type ProgresoRow = Pick<
  Tables<'progreso_video'>,
  'id' | 'trabajador_id' | 'curso_id' | 'segundos_vistos' | 'max_posicion' | 'porcentaje' | 'completado_at' | 'updated_at'
>;

/** Curso con su video efectivo: el de Stream asignado (si está listo, 0018) o el `video_url` propio. */
function toCurso(row: CursoRow): Curso {
  const video = row.videos?.estado === 'listo' && row.videos.duracion_seg !== null ? row.videos : null;
  return {
    id: row.id,
    empresaId: row.empresa_id,
    titulo: row.titulo,
    subtitulo: row.subtitulo,
    videoUrl: row.video_url,
    streamId: video?.stream_uid ?? null,
    videoId: row.video_id,
    duracionSeg: video?.duracion_seg ?? row.duracion_seg,
    porcentajeMinimo: video?.porcentaje_minimo ?? row.porcentaje_minimo,
    requierePeligros: row.requiere_peligros,
  };
}

function toProgreso(row: ProgresoRow): RegistroProgreso {
  return {
    id: row.id,
    trabajadorId: row.trabajador_id,
    cursoId: row.curso_id,
    segundosVistos: row.segundos_vistos,
    maxPosicion: row.max_posicion,
    // `numeric` llega como número en JSON; se normaliza por si el driver lo entrega como texto.
    porcentaje: Number(row.porcentaje),
    completadoAt: row.completado_at,
    updatedAt: row.updated_at,
  };
}

export function cursosRepository(db: Db): CursosRepository {
  return {
    async findActivoDeEmpresa(cursoId, empresaId) {
      const { data, error } = await db
        .from('cursos')
        .select(CURSO_COLUMNAS)
        .eq('id', cursoId)
        .eq('empresa_id', empresaId)
        .eq('activo', true)
        .maybeSingle();
      if (error) fallo('cursos.findActivoDeEmpresa', error);
      return data && toCurso(data);
    },
    async listActivosDeEmpresa(empresaId) {
      const { data, error } = await db
        .from('cursos')
        .select(CURSO_COLUMNAS)
        .eq('empresa_id', empresaId)
        .eq('activo', true)
        .order('created_at', { ascending: true });
      if (error) fallo('cursos.listActivosDeEmpresa', error);
      return data.map(toCurso);
    },
  };
}

export function progresoRepository(db: Db, cicloDe: CicloDe): ProgresoRepository {
  async function find(trabajadorId: string, cursoId: string): Promise<RegistroProgreso | null> {
    const { ciclo } = await cicloDe(trabajadorId);
    const { data, error } = await db
      .from('progreso_video')
      .select(PROGRESO_COLUMNAS)
      .eq('trabajador_id', trabajadorId)
      .eq('curso_id', cursoId)
      .eq('ciclo', ciclo)
      .maybeSingle();
    if (error) fallo('progreso.find', error);
    return data && toProgreso(data);
  }

  return {
    find,
    async ensure(trabajadorId, cursoId) {
      const existente = await find(trabajadorId, cursoId);
      if (existente) return existente;
      // `on conflict do nothing`: si dos peticiones lo crean a la vez, gana una y la otra lo lee.
      const { ciclo } = await cicloDe(trabajadorId);
      const { error } = await db
        .from('progreso_video')
        .upsert(
          { trabajador_id: trabajadorId, curso_id: cursoId, ciclo },
          { onConflict: 'trabajador_id,curso_id,ciclo', ignoreDuplicates: true },
        );
      if (error) fallo('progreso.ensure', error);
      const creado = await find(trabajadorId, cursoId);
      if (!creado) {
        log.error('db_no_guardado', { operacion: 'progreso.ensure' });
        throw errores.baseDeDatos();
      }
      return creado;
    },
    async updateSiNoCambio(id, versionLeida, cambios: CambiosProgreso) {
      const { data, error } = await db
        .from('progreso_video')
        .update({
          segundos_vistos: cambios.segundosVistos,
          max_posicion: cambios.maxPosicion,
          porcentaje: cambios.porcentaje,
          completado_at: cambios.completadoAt,
          updated_at: cambios.updatedAt,
        })
        .eq('id', id)
        .eq('updated_at', versionLeida)
        .select(PROGRESO_COLUMNAS)
        .maybeSingle();
      if (error) fallo('progreso.updateSiNoCambio', error);
      return data && toProgreso(data);
    },
    async reiniciar(trabajadorId, cursoId, updatedAt) {
      const { ciclo } = await cicloDe(trabajadorId);
      const { error } = await db
        .from('progreso_video')
        .update({ segundos_vistos: 0, max_posicion: 0, porcentaje: 0, completado_at: null, updated_at: updatedAt })
        .eq('trabajador_id', trabajadorId)
        .eq('curso_id', cursoId)
        .eq('ciclo', ciclo);
      if (error) fallo('progreso.reiniciar', error);
    },
    async listDeTrabajador(trabajadorId, cursoIds) {
      const { ciclo } = await cicloDe(trabajadorId);
      const { data, error } = await db
        .from('progreso_video')
        .select(PROGRESO_COLUMNAS)
        .eq('trabajador_id', trabajadorId)
        .eq('ciclo', ciclo)
        .in('curso_id', [...cursoIds]);
      if (error) fallo('progreso.listDeTrabajador', error);
      return data.map(toProgreso);
    },
  };
}
