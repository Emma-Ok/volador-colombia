import type { PostgrestError } from '@supabase/supabase-js';
import type { Db } from '../db/supabase.ts';
import type { Tables } from '../db/database.types.ts';
import { errores } from '../lib/errors.ts';
import type {
  CambiosProgreso,
  Curso,
  CursosRepository,
  EmpresasRepository,
  ProgresoRepository,
  RegistroProgreso,
  Repositories,
  SesionesRepository,
  TrabajadoresRepository,
} from './types.ts';

/** Registra el detalle técnico (solo en logs del Worker) y responde un 500 genérico. */
function fallo(operacion: string, error: PostgrestError): never {
  console.error(`[db] ${operacion}: ${error.code} ${error.message}`);
  throw errores.baseDeDatos();
}

const CURSO_COLUMNAS = 'id, empresa_id, titulo, subtitulo, video_url, duracion_seg, porcentaje_minimo' as const;
const PROGRESO_COLUMNAS =
  'id, trabajador_id, curso_id, segundos_vistos, max_posicion, porcentaje, completado_at, updated_at' as const;

type CursoRow = Pick<Tables<'cursos'>, 'id' | 'empresa_id' | 'titulo' | 'subtitulo' | 'video_url' | 'duracion_seg' | 'porcentaje_minimo'>;
type ProgresoRow = Pick<
  Tables<'progreso_video'>,
  'id' | 'trabajador_id' | 'curso_id' | 'segundos_vistos' | 'max_posicion' | 'porcentaje' | 'completado_at' | 'updated_at'
>;

function toCurso(row: CursoRow): Curso {
  return {
    id: row.id,
    empresaId: row.empresa_id,
    titulo: row.titulo,
    subtitulo: row.subtitulo,
    videoUrl: row.video_url,
    duracionSeg: row.duracion_seg,
    porcentajeMinimo: row.porcentaje_minimo,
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

function empresasRepository(db: Db): EmpresasRepository {
  return {
    async findByCodigoAcceso(codigo) {
      const { data, error } = await db.from('empresas').select('id, nombre').eq('codigo_acceso', codigo).maybeSingle();
      if (error) fallo('empresas.findByCodigoAcceso', error);
      return data;
    },
  };
}

function trabajadoresRepository(db: Db): TrabajadoresRepository {
  return {
    async findByEmpresaYCedula(empresaId, cedula) {
      const { data, error } = await db
        .from('trabajadores')
        .select('id, empresa_id, nombre')
        .eq('empresa_id', empresaId)
        .eq('cedula', cedula)
        .maybeSingle();
      if (error) fallo('trabajadores.findByEmpresaYCedula', error);
      return data && { id: data.id, empresaId: data.empresa_id, nombre: data.nombre };
    },
  };
}

function sesionesRepository(db: Db): SesionesRepository {
  return {
    async create({ trabajadorId, tokenHash, expiresAt }) {
      const { error } = await db
        .from('sesiones')
        .insert({ trabajador_id: trabajadorId, token_hash: tokenHash, expires_at: expiresAt });
      if (error) fallo('sesiones.create', error);
    },
    async findActivaPorHash(tokenHash, ahora) {
      const { data, error } = await db
        .from('sesiones')
        .select('trabajador_id, trabajadores!inner(empresa_id, nombre)')
        .eq('token_hash', tokenHash)
        .gt('expires_at', ahora)
        .maybeSingle();
      if (error) fallo('sesiones.findActivaPorHash', error);
      if (!data) return null;
      return { trabajadorId: data.trabajador_id, empresaId: data.trabajadores.empresa_id, nombre: data.trabajadores.nombre };
    },
    async deleteByHash(tokenHash) {
      const { error } = await db.from('sesiones').delete().eq('token_hash', tokenHash);
      if (error) fallo('sesiones.deleteByHash', error);
    },
    async deleteVencidas(trabajadorId, ahora) {
      const { error } = await db.from('sesiones').delete().eq('trabajador_id', trabajadorId).lte('expires_at', ahora);
      if (error) fallo('sesiones.deleteVencidas', error);
    },
  };
}

function cursosRepository(db: Db): CursosRepository {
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

function progresoRepository(db: Db): ProgresoRepository {
  async function find(trabajadorId: string, cursoId: string): Promise<RegistroProgreso | null> {
    const { data, error } = await db
      .from('progreso_video')
      .select(PROGRESO_COLUMNAS)
      .eq('trabajador_id', trabajadorId)
      .eq('curso_id', cursoId)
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
      const { error } = await db
        .from('progreso_video')
        .upsert({ trabajador_id: trabajadorId, curso_id: cursoId }, { onConflict: 'trabajador_id,curso_id', ignoreDuplicates: true });
      if (error) fallo('progreso.ensure', error);
      const creado = await find(trabajadorId, cursoId);
      if (!creado) {
        console.error('[db] progreso.ensure: el registro no aparece después de crearlo');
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
  };
}

export function createSupabaseRepositories(db: Db): Repositories {
  return {
    empresas: empresasRepository(db),
    trabajadores: trabajadoresRepository(db),
    sesiones: sesionesRepository(db),
    cursos: cursosRepository(db),
    progreso: progresoRepository(db),
  };
}
