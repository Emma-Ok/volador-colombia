import type { PostgrestError } from '@supabase/supabase-js';
import { AUDIENCIAS, ESTADOS_VERSION, type PreguntaPayload } from '@volador/shared';
import { z } from 'zod';
import type { Db } from './cliente.ts';
import { errores } from '../../dominio/errores.ts';
import type { ContenidoRepository, VersionPrograma } from '../../puertos/contenido.ts';
import { fallo, UNIQUE_VIOLATION, NO_ES_BORRADOR, FOREIGN_KEY_VIOLATION, aJson } from './comun.ts';
import { VERSION_EVALUACION_COLUMNAS, toVersionEvaluacion } from './evaluacion.ts';
import { describirZod, log } from '../../lib/log.ts';

const ActividadCatalogoRowSchema = z.object({
  id: z.string(),
  clave: z.string(),
  tipo: z.enum(['formato', 'documento']),
  titulo: z.string(),
  codigo: z.string().nullable(),
  descripcion: z.string().nullable(),
  config: z.record(z.string(), z.unknown()),
  formato_id: z.string().nullable(),
  secciones: z.object({ programas: z.object({ empresa_id: z.string(), audiencia: z.enum(AUDIENCIAS), version: z.number().int() }) }),
});

const VersionProgramaRowSchema = z.object({
  id: z.string(),
  version: z.number().int(),
  estado: z.enum(ESTADOS_VERSION),
  nombre: z.string(),
  publicado_at: z.string().nullable(),
  updated_at: z.string(),
});

/** Columnas de `preguntas` que define el editor (las abiertas no califican ni llevan opciones). */
function filaPregunta(p: PreguntaPayload) {
  return {
    tipo: p.tipo,
    enunciado: p.enunciado,
    ayuda: p.ayuda,
    seleccionar: p.tipo === 'multiple_n' ? p.seleccionar : null,
    grupos: p.tipo === 'grupos' && p.grupos ? p.grupos.map((g) => ({ id: g.id, titulo: g.titulo, seleccionar: g.seleccionar })) : null,
    califica: p.tipo === 'abierta' ? false : p.califica,
    puntos: p.puntos,
    activa: true,
  };
}

/** Opciones de la pregunta para `contenido_crear_pregunta` / `contenido_guardar_pregunta` (en orden). */
function opcionesPregunta(p: PreguntaPayload) {
  if (p.tipo === 'abierta') return [];
  return p.opciones.map((o) => ({
    texto: o.texto,
    es_correcta: o.esCorrecta,
    grupo: p.tipo === 'grupos' ? (o.grupo ?? null) : null,
    fija: o.fija,
  }));
}

/** Ejecuta una operación que exige un borrador: `false` si ya no lo es. */
async function sobreBorrador(operacion: string, llamada: PromiseLike<{ error: PostgrestError | null }>): Promise<boolean> {
  const { error } = await llamada;
  if (error?.code === NO_ES_BORRADOR) return false;
  if (error) fallo(operacion, error);
  return true;
}
function idDe(operacion: string, data: unknown): string {
  const id = z.uuid().safeParse(data);
  if (!id.success) {
    log.error('db_sin_borrador', { operacion });
    throw errores.baseDeDatos();
  }
  return id.data;
}

/** ContenidoRepository: borradorEvaluacion, publicarEvaluacion, descartarEvaluacion, listVersionesEvaluacion, borradorPrograma, publicarPrograma, descartarPrograma. */
function contenidoRepositoryGrupo1(
  db: Db,
): Pick<
  ContenidoRepository,
  | 'borradorEvaluacion'
  | 'publicarEvaluacion'
  | 'descartarEvaluacion'
  | 'listVersionesEvaluacion'
  | 'borradorPrograma'
  | 'publicarPrograma'
  | 'descartarPrograma'
> {
  return {
    async borradorEvaluacion(cursoId, adminId) {
      const { data, error } = await db.rpc('contenido_borrador_evaluacion', { p_curso_id: cursoId, p_admin_id: adminId });
      if (error) fallo('contenido.borradorEvaluacion', error);
      return idDe('contenido.borradorEvaluacion', data);
    },
    publicarEvaluacion(versionId, adminId) {
      return sobreBorrador(
        'contenido.publicarEvaluacion',
        db.rpc('contenido_publicar_evaluacion', { p_version_id: versionId, p_admin_id: adminId }),
      );
    },
    descartarEvaluacion(versionId) {
      return sobreBorrador('contenido.descartarEvaluacion', db.rpc('contenido_descartar_evaluacion', { p_version_id: versionId }));
    },
    async listVersionesEvaluacion(cursoId) {
      const { data, error } = await db
        .from('evaluacion_versiones')
        .select(VERSION_EVALUACION_COLUMNAS)
        .eq('curso_id', cursoId)
        .order('version', { ascending: false });
      if (error) fallo('contenido.listVersionesEvaluacion', error);
      return data.map(toVersionEvaluacion);
    },
    async borradorPrograma(empresaId, audiencia, adminId) {
      const { data, error } = await db.rpc('contenido_borrador_programa', {
        p_empresa_id: empresaId,
        p_audiencia: audiencia,
        p_admin_id: adminId,
      });
      if (error) fallo('contenido.borradorPrograma', error);
      return idDe('contenido.borradorPrograma', data);
    },
    publicarPrograma(programaId, adminId) {
      return sobreBorrador(
        'contenido.publicarPrograma',
        db.rpc('contenido_publicar_programa', { p_programa_id: programaId, p_admin_id: adminId }),
      );
    },
    descartarPrograma(programaId) {
      return sobreBorrador('contenido.descartarPrograma', db.rpc('contenido_descartar_programa', { p_programa_id: programaId }));
    },
  };
}

/** ContenidoRepository: catalogoActividades, editarActividad, moverActividad. */
function contenidoRepositoryGrupo2(
  db: Db,
): Pick<ContenidoRepository, 'catalogoActividades' | 'editarActividad' | 'guardarFormularioAsistencia' | 'moverActividad'> {
  return {
    async catalogoActividades(empresaId) {
      const { data, error } = await db
        .from('actividades')
        .select(
          'id, clave, tipo, titulo, codigo, descripcion, config, formato_id, secciones!inner(programas!inner(empresa_id, audiencia, version))',
        )
        .in('tipo', ['formato', 'documento'])
        .eq('secciones.programas.empresa_id', empresaId)
        .limit(2000);
      if (error) fallo('contenido.catalogoActividades', error);
      const filas = z.array(ActividadCatalogoRowSchema).safeParse(data);
      if (!filas.success) {
        log.error('db_forma_inesperada', { origen: 'contenido.catalogoActividades', ...describirZod(filas.error) });
        throw errores.baseDeDatos();
      }
      return filas.data.map((r) => ({
        id: r.id,
        clave: r.clave,
        audiencia: r.secciones.programas.audiencia,
        programaVersion: r.secciones.programas.version,
        tipo: r.tipo,
        titulo: r.titulo,
        codigo: r.codigo,
        descripcion: r.descripcion,
        config: r.config,
        formatoId: r.formato_id,
      }));
    },
    guardarFormularioAsistencia(actividadId, formulario) {
      return sobreBorrador(
        'contenido.guardarFormularioAsistencia',
        db.rpc('contenido_formulario_asistencia', { p_actividad_id: actividadId, p_formulario: formulario && aJson(formulario) }),
      );
    },
    editarActividad(actividadId, d) {
      return sobreBorrador(
        'contenido.editarActividad',
        db.rpc('contenido_editar_actividad', {
          p_actividad_id: actividadId,
          p_titulo: d.titulo,
          p_descripcion: d.descripcion ?? '',
          p_obligatoria: d.obligatoria,
          ...(d.config !== undefined ? { p_config: aJson(d.config) } : {}),
          ...(d.cursoId !== undefined ? { p_curso_id: d.cursoId } : {}),
        }),
      );
    },
    async moverActividad(actividadId, direccion) {
      const { data, error } = await db.rpc('contenido_mover_actividad', { p_actividad_id: actividadId, p_direccion: direccion });
      if (error?.code === NO_ES_BORRADOR) return 'no_borrador';
      if (error) fallo('contenido.moverActividad', error);
      return data === true ? 'ok' : 'extremo';
    },
  };
}

/** ContenidoRepository: agregarActividad, quitarActividad, guardarEsquemaFormato, actualizarConfigEvaluacion. */
function contenidoRepositoryGrupo3(
  db: Db,
): Pick<ContenidoRepository, 'agregarActividad' | 'quitarActividad' | 'guardarEsquemaFormato' | 'actualizarConfigEvaluacion'> {
  return {
    async agregarActividad(n) {
      const { data, error } = await db.rpc('contenido_agregar_actividad', {
        p_seccion_id: n.seccionId,
        p_tipo: n.tipo,
        p_titulo: n.titulo,
        p_config: aJson(n.config),
        ...(n.codigo !== null ? { p_codigo: n.codigo } : {}),
        ...(n.descripcion !== null ? { p_descripcion: n.descripcion } : {}),
        ...(n.formatoId !== null ? { p_formato_id: n.formatoId } : {}),
        ...(n.clave !== null ? { p_clave: n.clave } : {}),
      });
      if (error?.code === NO_ES_BORRADOR) return 'no_borrador';
      if (error?.code === UNIQUE_VIOLATION) return 'duplicada';
      if (error) fallo('contenido.agregarActividad', error);
      return { id: idDe('contenido.agregarActividad', data) };
    },
    async quitarActividad(actividadId) {
      const { error } = await db.rpc('contenido_quitar_actividad', { p_actividad_id: actividadId });
      if (error?.code === NO_ES_BORRADOR) return 'no_borrador';
      if (error?.code === FOREIGN_KEY_VIOLATION) return 'dependida';
      if (error) fallo('contenido.quitarActividad', error);
      return 'ok';
    },
    async guardarEsquemaFormato(formatoId, empresaId, esquema) {
      const { error } = await db
        .from('formatos')
        .update({ esquema: aJson(esquema) })
        .eq('id', formatoId)
        .eq('empresa_id', empresaId);
      if (error) fallo('contenido.guardarEsquemaFormato', error);
    },
    async actualizarConfigEvaluacion(versionId, config) {
      const { data, error } = await db
        .from('evaluacion_versiones')
        .update({
          preguntas_por_intento: config.preguntasPorIntento,
          nota_minima: config.notaMinima,
          modo_nota: config.modoNota,
          max_intentos: config.maxIntentos,
          orden_fijo: config.ordenFijo,
          updated_at: new Date().toISOString(),
        })
        .eq('id', versionId)
        .eq('estado', 'borrador')
        .select('id');
      if (error) fallo('contenido.actualizarConfigEvaluacion', error);
      return data.length > 0;
    },
  };
}

/** ContenidoRepository: crearPregunta, reemplazarPregunta, eliminarPregunta, findVersionDePregunta, ordenarPreguntas. */
function contenidoRepositoryGrupo4(
  db: Db,
): Pick<ContenidoRepository, 'crearPregunta' | 'reemplazarPregunta' | 'eliminarPregunta' | 'findVersionDePregunta' | 'ordenarPreguntas'> {
  return {
    async crearPregunta(versionId, cursoId, pregunta) {
      const { data, error } = await db.rpc('contenido_crear_pregunta', {
        p_version_id: versionId,
        p_curso_id: cursoId,
        p_fila: filaPregunta(pregunta),
        p_opciones: opcionesPregunta(pregunta),
      });
      if (error?.code === NO_ES_BORRADOR) return null;
      if (error) fallo('contenido.crearPregunta', error);
      return idDe('contenido.crearPregunta', data);
    },
    reemplazarPregunta(versionId, cursoId, preguntaId, pregunta) {
      return sobreBorrador(
        'contenido.reemplazarPregunta',
        db.rpc('contenido_guardar_pregunta', {
          p_version_id: versionId,
          p_curso_id: cursoId,
          p_pregunta_id: preguntaId,
          p_fila: filaPregunta(pregunta),
          p_opciones: opcionesPregunta(pregunta),
        }),
      );
    },
    eliminarPregunta(versionId, preguntaId) {
      return sobreBorrador(
        'contenido.eliminarPregunta',
        db.rpc('contenido_quitar_pregunta', { p_version_id: versionId, p_pregunta_id: preguntaId }),
      );
    },
    async findVersionDePregunta(preguntaId) {
      const { data, error } = await db.from('preguntas').select('version_id').eq('id', preguntaId).maybeSingle();
      if (error) fallo('contenido.findVersionDePregunta', error);
      return data?.version_id ?? null;
    },
    ordenarPreguntas(versionId, preguntaIds) {
      return sobreBorrador(
        'contenido.ordenarPreguntas',
        db.rpc('contenido_ordenar_preguntas', { p_version_id: versionId, p_ids: [...preguntaIds] }),
      );
    },
  };
}

/** ContenidoRepository: listVersionesPrograma. */
function contenidoRepositoryGrupo5(db: Db): Pick<ContenidoRepository, 'listVersionesPrograma'> {
  return {
    async listVersionesPrograma(empresaId, audiencia) {
      const { data, error } = await db
        .from('programas')
        .select('id, version, estado, nombre, publicado_at, updated_at')
        .eq('empresa_id', empresaId)
        .eq('audiencia', audiencia)
        .order('version', { ascending: false });
      if (error) fallo('contenido.listVersionesPrograma', error);
      const filas = z.array(VersionProgramaRowSchema).safeParse(data);
      if (!filas.success) {
        log.error('db_forma_inesperada', { origen: 'contenido.listVersionesPrograma', ...describirZod(filas.error) });
        throw errores.baseDeDatos();
      }
      return filas.data.map((f): VersionPrograma => ({
        id: f.id,
        version: f.version,
        estado: f.estado,
        nombre: f.nombre,
        publicadoAt: f.publicado_at,
        updatedAt: f.updated_at,
      }));
    },
  };
}

export function contenidoRepository(db: Db): ContenidoRepository {
  return {
    ...contenidoRepositoryGrupo1(db),
    ...contenidoRepositoryGrupo2(db),
    ...contenidoRepositoryGrupo3(db),
    ...contenidoRepositoryGrupo4(db),
    ...contenidoRepositoryGrupo5(db),
  };
}
