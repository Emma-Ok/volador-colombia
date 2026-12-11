import { ESTADOS_VERSION, MODOS_NOTA, GrupoPreguntaSchema, TIPOS_PREGUNTA } from '@volador/shared';
import { z } from 'zod';
import type { Db } from './cliente.ts';
import type { Json, Tables } from './database.types.ts';
import { errores } from '../../dominio/errores.ts';
import type {
  EvaluacionVersion,
  EvaluacionRepository,
  Intento,
  PreguntaConOpciones,
  RespuestaCalificada,
} from '../../puertos/evaluacion.ts';
import type { CicloDe } from './ciclos.ts';
import { fallo, UNIQUE_VIOLATION } from './comun.ts';
import { describirZod, log } from '../../lib/log.ts';

const INTENTO_COLUMNAS =
  'id, trabajador_id, curso_id, version_id, preguntas_ids, iniciado_at, finalizado_at, puntaje, total, aprobado, archivado' as const;

type IntentoRow = Pick<
  Tables<'intentos'>,
  | 'id'
  | 'trabajador_id'
  | 'curso_id'
  | 'version_id'
  | 'preguntas_ids'
  | 'iniciado_at'
  | 'finalizado_at'
  | 'puntaje'
  | 'total'
  | 'aprobado'
  | 'archivado'
>;

function toIntento(row: IntentoRow): Intento {
  return {
    id: row.id,
    trabajadorId: row.trabajador_id,
    cursoId: row.curso_id,
    versionId: row.version_id,
    preguntasIds: row.preguntas_ids,
    iniciadoAt: row.iniciado_at,
    finalizadoAt: row.finalizado_at,
    puntaje: row.puntaje,
    total: row.total,
    aprobado: row.aprobado,
    archivado: row.archivado,
  };
}

const PREGUNTA_COLUMNAS =
  'id, enunciado, tipo, ayuda, seleccionar, grupos, califica, puntos, opciones(id, texto, es_correcta, grupo, orden, fija)' as const;

/** Valida los jsonb y enums de una pregunta al leerla (la base solo garantiza la forma básica). */
const PreguntaRowSchema = z.object({
  tipo: z.enum(TIPOS_PREGUNTA),
  grupos: z.array(GrupoPreguntaSchema).nullable(),
});

function toPregunta(
  row: Pick<Tables<'preguntas'>, 'id' | 'enunciado' | 'tipo' | 'ayuda' | 'seleccionar' | 'grupos' | 'califica' | 'puntos'> & {
    opciones: Pick<Tables<'opciones'>, 'id' | 'texto' | 'es_correcta' | 'grupo' | 'orden' | 'fija'>[];
  },
): PreguntaConOpciones {
  const parsed = PreguntaRowSchema.safeParse({ tipo: row.tipo, grupos: row.grupos });
  if (!parsed.success) {
    log.error('db_forma_inesperada', { origen: 'preguntas', preguntaId: row.id, problema: 'tipo o grupos inválidos' });
    throw errores.baseDeDatos();
  }
  // Opciones en su `orden` (las anteriores a 0009 no lo tienen: quedan como vinieron).
  const opciones = [...row.opciones].sort((a, b) => (a.orden ?? Number.MAX_SAFE_INTEGER) - (b.orden ?? Number.MAX_SAFE_INTEGER));
  return {
    id: row.id,
    enunciado: row.enunciado,
    tipo: parsed.data.tipo,
    ayuda: row.ayuda,
    seleccionar: row.seleccionar,
    grupos: parsed.data.grupos,
    califica: row.califica,
    puntos: row.puntos,
    opciones: opciones.map((o) => ({ id: o.id, texto: o.texto, esCorrecta: o.es_correcta, grupo: o.grupo, fija: o.fija })),
  };
}

/** `respuestas.detalle` (jsonb) a partir de la respuesta validada. */
function detalleRespuesta(r: RespuestaCalificada): Json {
  const detalle: { [clave: string]: Json } = { opcionIds: [...r.opcionIds] };
  if (r.grupos) detalle['grupos'] = Object.fromEntries(Object.entries(r.grupos).map(([g, ids]) => [g, [...ids]]));
  if (r.texto !== null) detalle['texto'] = r.texto;
  return detalle;
}

/** `respuestas.detalle`: lo que marcó o escribió el trabajador. */
const DetalleRespuestaSchema = z.object({
  opcionIds: z.array(z.string()).optional(),
  texto: z.string().nullable().optional(),
});

export const VERSION_EVALUACION_COLUMNAS =
  'id, curso_id, version, estado, preguntas_por_intento, nota_minima, modo_nota, max_intentos, orden_fijo, basada_en, publicado_at, publicado_por, updated_at' as const;

const VersionEvaluacionRowSchema = z.object({
  id: z.string(),
  curso_id: z.string(),
  version: z.number().int(),
  estado: z.enum(ESTADOS_VERSION),
  preguntas_por_intento: z.number().int(),
  nota_minima: z.number().int(),
  modo_nota: z.enum(MODOS_NOTA),
  max_intentos: z.number().int(),
  orden_fijo: z.boolean(),
  basada_en: z.string().nullable(),
  publicado_at: z.string().nullable(),
  publicado_por: z.string().nullable(),
  updated_at: z.string(),
});

export function toVersionEvaluacion(raw: unknown): EvaluacionVersion {
  const row = VersionEvaluacionRowSchema.safeParse(raw);
  if (!row.success) {
    log.error('db_forma_inesperada', { origen: 'evaluacion_versiones', ...describirZod(row.error) });
    throw errores.baseDeDatos();
  }
  const r = row.data;
  return {
    id: r.id,
    cursoId: r.curso_id,
    version: r.version,
    estado: r.estado,
    preguntasPorIntento: r.preguntas_por_intento,
    notaMinima: r.nota_minima,
    modoNota: r.modo_nota,
    maxIntentos: r.max_intentos,
    ordenFijo: r.orden_fijo,
    basadaEn: r.basada_en,
    publicadoAt: r.publicado_at,
    publicadoPor: r.publicado_por,
    updatedAt: r.updated_at,
  };
}

/** EvaluacionRepository: findVersion, findVersionPublicada, listPreguntasActivas, findPreguntas, listIntentos. */
function evaluacionRepositoryGrupo1(
  db: Db,
  cicloDe: CicloDe,
): Pick<EvaluacionRepository, 'findVersion' | 'findVersionPublicada' | 'listPreguntasActivas' | 'findPreguntas' | 'listIntentos'> {
  return {
    async findVersion(versionId) {
      const { data, error } = await db.from('evaluacion_versiones').select(VERSION_EVALUACION_COLUMNAS).eq('id', versionId).maybeSingle();
      if (error) fallo('evaluacion.findVersion', error);
      return data && toVersionEvaluacion(data);
    },
    async findVersionPublicada(cursoId) {
      const { data, error } = await db
        .from('evaluacion_versiones')
        .select(VERSION_EVALUACION_COLUMNAS)
        .eq('curso_id', cursoId)
        .eq('estado', 'publicado')
        .maybeSingle();
      if (error) fallo('evaluacion.findVersionPublicada', error);
      return data && toVersionEvaluacion(data);
    },
    async listPreguntasActivas(versionId) {
      const { data, error } = await db
        .from('preguntas')
        .select(PREGUNTA_COLUMNAS)
        .eq('version_id', versionId)
        .eq('activa', true)
        .order('orden', { ascending: true, nullsFirst: false });
      if (error) fallo('evaluacion.listPreguntasActivas', error);
      return data.map(toPregunta);
    },
    async findPreguntas(ids) {
      if (ids.length === 0) return [];
      const { data, error } = await db
        .from('preguntas')
        .select(PREGUNTA_COLUMNAS)
        .in('id', [...ids]);
      if (error) fallo('evaluacion.findPreguntas', error);
      return data.map(toPregunta);
    },
    async listIntentos(trabajadorId, cursoId) {
      const { ciclo } = await cicloDe(trabajadorId);
      const { data, error } = await db
        .from('intentos')
        .select(INTENTO_COLUMNAS)
        .eq('trabajador_id', trabajadorId)
        .eq('curso_id', cursoId)
        .eq('ciclo', ciclo)
        .order('iniciado_at', { ascending: true });
      if (error) fallo('evaluacion.listIntentos', error);
      return data.map(toIntento);
    },
  };
}

/** EvaluacionRepository: versión de la evaluación que le toca a cada persona en su ciclo (findAsignacion, asignar). */
function asignacionesRepository(db: Db, cicloDe: CicloDe): Pick<EvaluacionRepository, 'findAsignacion' | 'asignar'> {
  return {
    async findAsignacion(trabajadorId, cursoId) {
      const { ciclo } = await cicloDe(trabajadorId);
      const { data, error } = await db
        .from('evaluacion_asignaciones')
        .select('version_id')
        .eq('trabajador_id', trabajadorId)
        .eq('curso_id', cursoId)
        .eq('ciclo', ciclo)
        .maybeSingle();
      if (error) fallo('evaluacion.findAsignacion', error);
      return data?.version_id ?? null;
    },
    async asignar(trabajadorId, cursoId, versionId) {
      const { ciclo } = await cicloDe(trabajadorId);
      // Idempotente: si otra petición la asignó a la vez, gana la primera (y se devuelve esa).
      const { error } = await db.from('evaluacion_asignaciones').upsert(
        { trabajador_id: trabajadorId, curso_id: cursoId, ciclo, version_id: versionId },
        {
          onConflict: 'trabajador_id,curso_id,ciclo',
          ignoreDuplicates: true,
        },
      );
      if (error) fallo('evaluacion.asignar', error);
      const asignada = await this.findAsignacion(trabajadorId, cursoId);
      if (!asignada) {
        log.error('db_no_guardado', { operacion: 'evaluacion.asignar' });
        throw errores.baseDeDatos();
      }
      return asignada;
    },
  };
}

/** EvaluacionRepository: listIntentosVigentes, findIntento, crearIntento, cerrarIntento, archivarIntentos. */
function evaluacionRepositoryGrupo2(
  db: Db,
  cicloDe: CicloDe,
): Pick<EvaluacionRepository, 'listIntentosVigentes' | 'findIntento' | 'crearIntento' | 'cerrarIntento' | 'archivarIntentos'> {
  return {
    async listIntentosVigentes(trabajadorId, cursoId) {
      const { ciclo } = await cicloDe(trabajadorId);
      const { data, error } = await db
        .from('intentos')
        .select(INTENTO_COLUMNAS)
        .eq('trabajador_id', trabajadorId)
        .eq('curso_id', cursoId)
        .eq('ciclo', ciclo)
        .eq('archivado', false)
        .order('iniciado_at', { ascending: true });
      if (error) fallo('evaluacion.listIntentosVigentes', error);
      return data.map(toIntento);
    },
    async findIntento(id) {
      const { data, error } = await db.from('intentos').select(INTENTO_COLUMNAS).eq('id', id).maybeSingle();
      if (error) fallo('evaluacion.findIntento', error);
      return data && toIntento(data);
    },
    async crearIntento({ trabajadorId, cursoId, versionId, preguntasIds }) {
      const { ciclo } = await cicloDe(trabajadorId);
      const { data, error } = await db
        .from('intentos')
        .insert({ trabajador_id: trabajadorId, curso_id: cursoId, ciclo, version_id: versionId, preguntas_ids: [...preguntasIds] })
        .select(INTENTO_COLUMNAS)
        .single();
      // Otro clic abrió un intento a la vez: el índice único deja uno solo abierto.
      if (error?.code === UNIQUE_VIOLATION) return null;
      if (error) fallo('evaluacion.crearIntento', error);
      return toIntento(data);
    },
    async cerrarIntento(intentoId, cierre) {
      // 1) Respuestas: `unique (intento_id, pregunta_id)` hace que un segundo envío simultáneo falle aquí.
      const insercion = await db.from('respuestas').insert(
        cierre.respuestas.map((r) => ({
          intento_id: intentoId,
          pregunta_id: r.preguntaId,
          // Opción única: también en `opcion_id` (compatibilidad con los reportes de F2).
          opcion_id: r.opcionIds.length === 1 && !r.grupos ? (r.opcionIds[0] ?? null) : null,
          detalle: detalleRespuesta(r),
          correcta: r.correcta,
        })),
      );
      if (insercion.error?.code === UNIQUE_VIOLATION) return false;
      if (insercion.error) fallo('evaluacion.cerrarIntento.respuestas', insercion.error);
      // 2) Cierre condicionado a que siga abierto.
      const { data, error } = await db
        .from('intentos')
        .update({ finalizado_at: cierre.finalizadoAt, puntaje: cierre.puntaje, total: cierre.total, aprobado: cierre.aprobado })
        .eq('id', intentoId)
        .is('finalizado_at', null)
        .eq('archivado', false)
        .select('id')
        .maybeSingle();
      if (error) fallo('evaluacion.cerrarIntento', error);
      return data !== null;
    },
    async archivarIntentos(trabajadorId, cursoId) {
      const { ciclo } = await cicloDe(trabajadorId);
      const { error } = await db
        .from('intentos')
        .update({ archivado: true })
        .eq('trabajador_id', trabajadorId)
        .eq('curso_id', cursoId)
        .eq('ciclo', ciclo)
        .eq('archivado', false);
      if (error) fallo('evaluacion.archivarIntentos', error);
    },
  };
}

/** EvaluacionRepository: listRespuestasParaRevision. */
function evaluacionRepositoryGrupo3(db: Db, cicloDe: CicloDe): Pick<EvaluacionRepository, 'listRespuestasParaRevision'> {
  return {
    async listRespuestasParaRevision(trabajadorId, cursoId) {
      const { ciclo } = await cicloDe(trabajadorId);
      const ultimo = await db
        .from('intentos')
        .select('id, finalizado_at')
        .eq('trabajador_id', trabajadorId)
        .eq('curso_id', cursoId)
        .eq('ciclo', ciclo)
        .not('finalizado_at', 'is', null)
        .order('finalizado_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (ultimo.error) fallo('evaluacion.listRespuestasParaRevision.intento', ultimo.error);
      if (!ultimo.data?.finalizado_at) return [];
      const respondidaAt = ultimo.data.finalizado_at;
      const { data, error } = await db
        .from('respuestas')
        .select('pregunta_id, detalle, preguntas(enunciado, orden)')
        .eq('intento_id', ultimo.data.id)
        .is('correcta', null)
        .not('detalle', 'is', null);
      if (error) fallo('evaluacion.listRespuestasParaRevision', error);
      const detalles = data.map((r) => ({ r, detalle: DetalleRespuestaSchema.safeParse(r.detalle) }));
      const ids = [...new Set(detalles.flatMap(({ detalle }) => (detalle.success ? (detalle.data.opcionIds ?? []) : [])))];
      const textos = new Map<string, string>();
      if (ids.length > 0) {
        const opciones = await db.from('opciones').select('id, texto').in('id', ids);
        if (opciones.error) fallo('evaluacion.listRespuestasParaRevision.opciones', opciones.error);
        for (const o of opciones.data) textos.set(o.id, o.texto);
      }
      return detalles
        .map(({ r, detalle }) => ({
          preguntaId: r.pregunta_id,
          enunciado: r.preguntas?.enunciado ?? '',
          orden: r.preguntas?.orden ?? null,
          texto: detalle.success ? (detalle.data.texto ?? null) : null,
          opciones: detalle.success ? (detalle.data.opcionIds ?? []).map((id) => textos.get(id) ?? '') : [],
          respondidaAt,
        }))
        .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
    },
  };
}

export function evaluacionRepository(db: Db, cicloDe: CicloDe): EvaluacionRepository {
  return {
    ...evaluacionRepositoryGrupo1(db, cicloDe),
    ...asignacionesRepository(db, cicloDe),
    ...evaluacionRepositoryGrupo2(db, cicloDe),
    ...evaluacionRepositoryGrupo3(db, cicloDe),
  };
}
