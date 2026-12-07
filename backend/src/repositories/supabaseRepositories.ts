import type { PostgrestError } from '@supabase/supabase-js';
import {
  ActividadSchema,
  AUDIENCIAS,
  ESTADOS_VERSION,
  ESTADOS_VIDEO,
  MODOS_NOTA,
  ESTADOS_REQUISITO,
  REGLAS_DOCUMENTOS,
  REQUISITOS_CONTRATISTA,
  audienciaDeTipo,
  CATEGORIAS_PELIGRO,
  EsquemaFormatoSchema,
  MODALIDADES_VINCULACION,
  ROLES_ADMIN,
  ValorCampoSchema,
  ESTADOS_ACTIVIDAD,
  ESTADOS_TRABAJADOR,
  GrupoPreguntaSchema,
  NIVELES_PELIGRO,
  TIPOS_PREGUNTA,
  TIPOS_TRABAJADOR,
  type Actividad,
  type PreguntaPayload,
  type DatosFormato,
  type ValorCampo,
} from '@volador/shared';
import { z } from 'zod';
import { CLAVE_ALMACEN_AUTH, type AlmacenAuth, type Db } from '../db/supabase.ts';
import type { Json, Tables, TablesInsert, TablesUpdate } from '../db/database.types.ts';
import { errores } from '../lib/errors.ts';
import type {
  ArchivoContratista,
  CambioRequisito,
  ContratistasRepository,
  RequisitoRegistro,
  AdminSesionesRepository,
  AdminsRepository,
  ArchivosRepository,
  AuditoriaRepository,
  CodigoCorreoRepository,
  ConsultasAdminRepository,
  ContenidoRepository,
  DatosTrabajador,
  EvaluacionVersion,
  VersionPrograma,
  VideoRegistro,
  VideosRepository,
  EmpresaContratista,
  EmpresasContratistasRepository,
  EnlacesAdminRepository,
  FilaCumplimiento,
  FilaImportacion,
  IdentificacionConTrabajador,
  IdentificacionGuardada,
  LoginEventosRepository,
  OtpEventosRepository,
  PeligroCatalogo,
  PeligrosRepository,
  ProgramaEmpresa,
  ProgramasRepository,
  RegistroActividad,
  TrabajadorCertificado,
  CambiosProgreso,
  Certificado,
  CertificadosRepository,
  Curso,
  CursosRepository,
  DatosCertificado,
  EmpresasRepository,
  EvaluacionRepository,
  Intento,
  PreguntaConOpciones,
  RespuestaCalificada,
  FormatoDefinicion,
  FormatosRepository,
  PerfilLaboral,
  RespuestaFormato,
  ProgresoRepository,
  RegistroProgreso,
  Repositories,
  SesionesRepository,
  TrabajadoresRepository,
} from './types.ts';
import { PERFIL_LABORAL_VACIO } from './types.ts';

/** Registra el detalle técnico (solo en logs del Worker) y responde un 500 genérico. */
function fallo(operacion: string, error: PostgrestError): never {
  console.error(`[db] ${operacion}: ${error.code} ${error.message}`);
  throw errores.baseDeDatos();
}

/** Violación de una restricción única de Postgres. */
const UNIQUE_VIOLATION = '23505';

/** PostgREST corta cada respuesta en `max_rows` (1000 por defecto en Supabase): las listas largas se paginan. */
const PAGINA_DB = 1000;

async function todasLasPaginas<T>(leer: (desde: number, hasta: number) => Promise<readonly T[]>): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += PAGINA_DB) {
    const pagina = await leer(desde, desde + PAGINA_DB - 1);
    filas.push(...pagina);
    if (pagina.length < PAGINA_DB) return filas;
  }
}

const TRABAJADOR_COLUMNAS = 'id, empresa_id, nombre, cedula, cargo, tipo, fecha_expedicion' as const;

function toTrabajador(
  row: Pick<Tables<'trabajadores'>, 'id' | 'empresa_id' | 'nombre' | 'cedula' | 'cargo' | 'tipo' | 'fecha_expedicion'>,
): TrabajadorCertificado {
  return {
    id: row.id,
    empresaId: row.empresa_id,
    nombre: row.nombre,
    cedula: row.cedula,
    cargo: row.cargo,
    tipo: row.tipo,
    fechaExpedicion: row.fecha_expedicion,
  };
}

/** Campos del dominio → columnas de `trabajadores` (solo los presentes). */
/**
 * Cambios del PATCH del panel → columnas. Volver a `Trabajador` suelta la empresa contratista: la CHECK
 * `trabajadores_empresa_contratista_solo_contratista` (0012) rechazaría la fila (500) si quedara asociada.
 */
export function aColumnasTrabajador(datos: Partial<DatosTrabajador>): TablesUpdate<'trabajadores'> {
  const fila: TablesUpdate<'trabajadores'> = {};
  if (datos.cedula !== undefined) fila.cedula = datos.cedula;
  if (datos.nombre !== undefined) fila.nombre = datos.nombre;
  if (datos.cargo !== undefined) fila.cargo = datos.cargo;
  if (datos.tipo !== undefined) fila.tipo = datos.tipo;
  if (datos.tipo === 'Trabajador') fila.empresa_contratista_id = null;
  if (datos.fechaExpedicion !== undefined) fila.fecha_expedicion = datos.fechaExpedicion;
  return fila;
}

/**
 * Fila del upsert de la importación. Solo lleva las columnas opcionales que vienen (una vacía no borra lo guardado),
 * salvo `empresa_contratista_id`: una fila de tipo `Trabajador` la pone en NULL (reclasificar a un contratista ya
 * asociado violaría la CHECK de 0012 con un 500 y dejaría la importación a medias).
 */
export function filaUpsertTrabajador(empresaId: string, f: FilaImportacion): TablesInsert<'trabajadores'> {
  const fila: TablesInsert<'trabajadores'> = { empresa_id: empresaId, cedula: f.cedula, nombre: f.nombre, cargo: f.cargo, tipo: f.tipo };
  if (f.fechaExpedicion) fila.fecha_expedicion = f.fechaExpedicion;
  if (f.empresaContratistaId) fila.empresa_contratista_id = f.empresaContratistaId;
  if (f.tipo === 'Trabajador') fila.empresa_contratista_id = null;
  const p = f.perfil ?? {};
  if (p.tipoDocumento) fila.tipo_documento = p.tipoDocumento;
  if (p.area) fila.area = p.area;
  if (p.sede) fila.sede = p.sede;
  if (p.fechaIngreso) fila.fecha_ingreso = p.fechaIngreso;
  if (p.relacionLaboral) fila.relacion_laboral = p.relacionLaboral;
  if (p.formaVinculacion) fila.forma_vinculacion = p.formaVinculacion;
  return fila;
}

const CURSO_COLUMNAS =
  'id, empresa_id, titulo, subtitulo, video_url, duracion_seg, porcentaje_minimo, requiere_peligros, video_id, videos(stream_uid, estado, duracion_seg, porcentaje_minimo)' as const;
const PROGRESO_COLUMNAS =
  'id, trabajador_id, curso_id, segundos_vistos, max_posicion, porcentaje, completado_at, updated_at' as const;

type CursoRow = Pick<
  Tables<'cursos'>,
  | 'id'
  | 'empresa_id'
  | 'titulo'
  | 'subtitulo'
  | 'video_url'
  | 'duracion_seg'
  | 'porcentaje_minimo'
  | 'requiere_peligros'
  | 'video_id'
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

function empresasRepository(db: Db): EmpresasRepository {
  return {
    async findByCodigoAcceso(codigo) {
      const { data, error } = await db.from('empresas').select('id, nombre').eq('codigo_acceso', codigo).maybeSingle();
      if (error) fallo('empresas.findByCodigoAcceso', error);
      return data;
    },
    async findParaCertificado(empresaId) {
      const { data, error } = await db
        .from('empresas')
        .select('id, nombre, nit, responsable_sst, representante_legal, logo_url, firma_sst_url, firma_representante_url')
        .eq('id', empresaId)
        .maybeSingle();
      if (error) fallo('empresas.findParaCertificado', error);
      return (
        data && {
          id: data.id,
          nombre: data.nombre,
          nit: data.nit,
          responsableSst: data.responsable_sst,
          representanteLegal: data.representante_legal,
          logoUrl: data.logo_url,
          firmaSstUrl: data.firma_sst_url,
          firmaRepresentanteUrl: data.firma_representante_url,
        }
      );
    },
  };
}

function trabajadoresRepository(db: Db): TrabajadoresRepository {
  return {
    async findByEmpresaYCedula(empresaId, cedula) {
      const { data, error } = await db
        .from('trabajadores')
        .select('id, empresa_id, nombre, fecha_expedicion, tipo')
        .eq('empresa_id', empresaId)
        .eq('cedula', cedula)
        .maybeSingle();
      if (error) fallo('trabajadores.findByEmpresaYCedula', error);
      return (
        data && { id: data.id, empresaId: data.empresa_id, nombre: data.nombre, fechaExpedicion: data.fecha_expedicion, tipo: data.tipo }
      );
    },
    async findParaCertificado(trabajadorId) {
      const { data, error } = await db
        .from('trabajadores')
        .select(TRABAJADOR_COLUMNAS)
        .eq('id', trabajadorId)
        .maybeSingle();
      if (error) fallo('trabajadores.findParaCertificado', error);
      return data && toTrabajador(data);
    },
    async findDeEmpresa(id, empresaId) {
      const { data, error } = await db
        .from('trabajadores')
        .select(TRABAJADOR_COLUMNAS)
        .eq('id', id)
        .eq('empresa_id', empresaId)
        .maybeSingle();
      if (error) fallo('trabajadores.findDeEmpresa', error);
      return data && toTrabajador(data);
    },
    async crear(empresaId, datos) {
      const { data, error } = await db
        .from('trabajadores')
        .insert({
          empresa_id: empresaId,
          cedula: datos.cedula,
          nombre: datos.nombre,
          cargo: datos.cargo,
          tipo: datos.tipo,
          fecha_expedicion: datos.fechaExpedicion,
        })
        .select(TRABAJADOR_COLUMNAS)
        .single();
      if (error?.code === UNIQUE_VIOLATION) return 'cedula_duplicada';
      if (error) fallo('trabajadores.crear', error);
      return toTrabajador(data);
    },
    async actualizar(id, empresaId, cambios) {
      const { data, error } = await db
        .from('trabajadores')
        .update(aColumnasTrabajador(cambios))
        .eq('id', id)
        .eq('empresa_id', empresaId)
        .select(TRABAJADOR_COLUMNAS)
        .maybeSingle();
      if (error?.code === UNIQUE_VIOLATION) return 'cedula_duplicada';
      if (error) fallo('trabajadores.actualizar', error);
      return data && toTrabajador(data);
    },
    async listCedulas(empresaId) {
      const filas = await todasLasPaginas(async (desde, hasta) => {
        const { data, error } = await db
          .from('trabajadores')
          .select('cedula')
          .eq('empresa_id', empresaId)
          .order('cedula')
          .range(desde, hasta);
        if (error) fallo('trabajadores.listCedulas', error);
        return data;
      });
      return new Set(filas.map((f) => f.cedula));
    },
    async upsertMuchos(empresaId, filas) {
      // Un upsert en bloque pone en NULL las columnas que faltan en una fila: se agrupan las filas por las columnas
      // opcionales que traen (fecha de expedición y perfil laboral), para que una vacía no borre lo que ya estaba.
      const grupos = new Map<string, TablesInsert<'trabajadores'>[]>();
      for (const f of filas) {
        const fila = filaUpsertTrabajador(empresaId, f);
        const forma = Object.keys(fila).sort().join(',');
        grupos.set(forma, [...(grupos.get(forma) ?? []), fila]);
      }
      for (const grupo of grupos.values()) {
        for (let i = 0; i < grupo.length; i += 500) {
          const { error } = await db.from('trabajadores').upsert(grupo.slice(i, i + 500), { onConflict: 'empresa_id,cedula' });
          if (error) fallo('trabajadores.upsertMuchos', error);
        }
      }
    },
    async idsSinFechaExpedicion(empresaId, ids) {
      if (ids.length === 0) return new Set<string>();
      const { data, error } = await db
        .from('trabajadores')
        .select('id')
        .eq('empresa_id', empresaId)
        .in('id', [...ids])
        .is('fecha_expedicion', null);
      if (error) fallo('trabajadores.idsSinFechaExpedicion', error);
      return new Set(data.map((f) => f.id));
    },
    async contarSinFechaExpedicion(empresaId) {
      const { count, error } = await db
        .from('trabajadores')
        .select('id', { count: 'exact', head: true })
        .eq('empresa_id', empresaId)
        .is('fecha_expedicion', null);
      if (error) fallo('trabajadores.contarSinFechaExpedicion', error);
      return count ?? 0;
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
        .select('trabajador_id, trabajadores!inner(empresa_id, nombre, tipo)')
        .eq('token_hash', tokenHash)
        .gt('expires_at', ahora)
        .maybeSingle();
      if (error) fallo('sesiones.findActivaPorHash', error);
      if (!data) return null;
      return {
        trabajadorId: data.trabajador_id,
        empresaId: data.trabajadores.empresa_id,
        nombre: data.trabajadores.nombre,
        // El tipo se lee en cada petición: si el admin lo cambia, la siguiente petición ya usa la otra audiencia.
        audiencia: audienciaDeTipo(data.trabajadores.tipo),
      };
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
    async reiniciar(trabajadorId, cursoId, updatedAt) {
      const { error } = await db
        .from('progreso_video')
        .update({ segundos_vistos: 0, max_posicion: 0, porcentaje: 0, completado_at: null, updated_at: updatedAt })
        .eq('trabajador_id', trabajadorId)
        .eq('curso_id', cursoId);
      if (error) fallo('progreso.reiniciar', error);
    },
    async listDeTrabajador(trabajadorId, cursoIds) {
      const { data, error } = await db
        .from('progreso_video')
        .select(PROGRESO_COLUMNAS)
        .eq('trabajador_id', trabajadorId)
        .in('curso_id', [...cursoIds]);
      if (error) fallo('progreso.listDeTrabajador', error);
      return data.map(toProgreso);
    },
  };
}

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
    console.error(`[evaluacion] pregunta ${row.id} con tipo o grupos inválidos`);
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

const VERSION_EVALUACION_COLUMNAS =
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

function toVersionEvaluacion(raw: unknown): EvaluacionVersion {
  const row = VersionEvaluacionRowSchema.safeParse(raw);
  if (!row.success) {
    console.error('[db] versión de evaluación con forma inesperada', row.error.issues[0]);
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

function evaluacionRepository(db: Db): EvaluacionRepository {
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
    async findAsignacion(trabajadorId, cursoId) {
      const { data, error } = await db
        .from('evaluacion_asignaciones')
        .select('version_id')
        .eq('trabajador_id', trabajadorId)
        .eq('curso_id', cursoId)
        .maybeSingle();
      if (error) fallo('evaluacion.findAsignacion', error);
      return data?.version_id ?? null;
    },
    async asignar(trabajadorId, cursoId, versionId) {
      // Idempotente: si otra petición la asignó a la vez, gana la primera (y se devuelve esa).
      const { error } = await db
        .from('evaluacion_asignaciones')
        .upsert({ trabajador_id: trabajadorId, curso_id: cursoId, version_id: versionId }, {
          onConflict: 'trabajador_id,curso_id',
          ignoreDuplicates: true,
        });
      if (error) fallo('evaluacion.asignar', error);
      const asignada = await this.findAsignacion(trabajadorId, cursoId);
      if (!asignada) {
        console.error('[db] evaluacion.asignar: la asignación no quedó guardada');
        throw errores.baseDeDatos();
      }
      return asignada;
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
      const { data, error } = await db.from('preguntas').select(PREGUNTA_COLUMNAS).in('id', [...ids]);
      if (error) fallo('evaluacion.findPreguntas', error);
      return data.map(toPregunta);
    },
    async listIntentos(trabajadorId, cursoId) {
      const { data, error } = await db
        .from('intentos')
        .select(INTENTO_COLUMNAS)
        .eq('trabajador_id', trabajadorId)
        .eq('curso_id', cursoId)
        .order('iniciado_at', { ascending: true });
      if (error) fallo('evaluacion.listIntentos', error);
      return data.map(toIntento);
    },
    async listIntentosVigentes(trabajadorId, cursoId) {
      const { data, error } = await db
        .from('intentos')
        .select(INTENTO_COLUMNAS)
        .eq('trabajador_id', trabajadorId)
        .eq('curso_id', cursoId)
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
      const { data, error } = await db
        .from('intentos')
        .insert({ trabajador_id: trabajadorId, curso_id: cursoId, version_id: versionId, preguntas_ids: [...preguntasIds] })
        .select(INTENTO_COLUMNAS)
        .single();
      // Otro clic abrió un intento a la vez: el índice único deja uno solo abierto.
      if (error?.code === UNIQUE_VIOLATION) return null;
      if (error) fallo('evaluacion.crearIntento', error);
      return toIntento(data);
    },
    async cerrarIntento(intentoId, cierre) {
      // 1) Respuestas: `unique (intento_id, pregunta_id)` hace que un segundo envío simultáneo falle aquí.
      const insercion = await db
        .from('respuestas')
        .insert(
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
      const { error } = await db
        .from('intentos')
        .update({ archivado: true })
        .eq('trabajador_id', trabajadorId)
        .eq('curso_id', cursoId)
        .eq('archivado', false);
      if (error) fallo('evaluacion.archivarIntentos', error);
    },
    async listRespuestasParaRevision(trabajadorId, cursoId) {
      const ultimo = await db
        .from('intentos')
        .select('id, finalizado_at')
        .eq('trabajador_id', trabajadorId)
        .eq('curso_id', cursoId)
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

/** Valida el jsonb `datos` al leerlo (la base solo garantiza que es un objeto). */
const DatosCertificadoSchema = z.object({
  empresa: z.string(),
  nit: z.string().nullable(),
  nombre: z.string(),
  cedula: z.string(),
  cargo: z.string().nullable(),
  tipo: z.string().nullable(),
  curso: z.string(),
  puntaje: z.number().int(),
  total: z.number().int(),
  fecha: z.iso.date(),
  responsable_sst: z.string().nullable(),
  representante_legal: z.string().nullable(),
  requiere_peligros: z.boolean().default(false),
  clase: z.literal('ingreso_contratista').optional(),
  empresa_contratista: z.string().nullable().optional(),
  nit_contratista: z.string().nullable().optional(),
  vence_el: z.iso.date().nullable().optional(),
  programa_version: z.number().int().optional(),
  evaluacion_version: z.number().int().nullable().optional(),
}) satisfies z.ZodType<DatosCertificado>;

const CERTIFICADO_COLUMNAS =
  'id, codigo, trabajador_id, curso_id, programa_id, intento_id, emitido_at, vence_el, pdf_path, datos, revocado, revocado_at, revocado_motivo, archivado_at' as const;

type CertificadoRow = Pick<
  Tables<'certificados'>,
  | 'id'
  | 'codigo'
  | 'trabajador_id'
  | 'curso_id'
  | 'programa_id'
  | 'intento_id'
  | 'emitido_at'
  | 'vence_el'
  | 'pdf_path'
  | 'datos'
  | 'revocado'
  | 'revocado_at'
  | 'revocado_motivo'
  | 'archivado_at'
>;

function toCertificado(row: CertificadoRow): Certificado {
  const datos = DatosCertificadoSchema.safeParse(row.datos);
  if (!datos.success) {
    console.error(`[db] certificado ${row.id}: datos con forma inesperada`, datos.error.issues[0]);
    throw errores.baseDeDatos();
  }
  return {
    id: row.id,
    codigo: row.codigo,
    trabajadorId: row.trabajador_id,
    cursoId: row.curso_id,
    programaId: row.programa_id,
    intentoId: row.intento_id,
    emitidoAt: row.emitido_at,
    venceEl: row.vence_el,
    pdfPath: row.pdf_path,
    datos: datos.data,
    revocado: row.revocado,
    revocadoAt: row.revocado_at,
    revocadoMotivo: row.revocado_motivo,
    archivadoAt: row.archivado_at,
  };
}

function certificadosRepository(db: Db): CertificadosRepository {
  return {
    async findByTrabajadorPrograma(trabajadorId, programaId) {
      const { data, error } = await db
        .from('certificados')
        .select(CERTIFICADO_COLUMNAS)
        .eq('trabajador_id', trabajadorId)
        .eq('programa_id', programaId)
        .is('archivado_at', null)
        .maybeSingle();
      if (error) fallo('certificados.findByTrabajadorPrograma', error);
      return data && toCertificado(data);
    },
    async findByCodigo(codigo) {
      const { data, error } = await db.from('certificados').select(CERTIFICADO_COLUMNAS).eq('codigo', codigo).maybeSingle();
      if (error) fallo('certificados.findByCodigo', error);
      return data && toCertificado(data);
    },
    async crear(nuevo) {
      const { data, error } = await db
        .from('certificados')
        .insert({
          codigo: nuevo.codigo,
          trabajador_id: nuevo.trabajadorId,
          curso_id: nuevo.cursoId,
          programa_id: nuevo.programaId,
          intento_id: nuevo.intentoId,
          emitido_at: nuevo.emitidoAt,
          vence_el: nuevo.venceEl ?? null,
          datos: { ...nuevo.datos },
        })
        .select(CERTIFICADO_COLUMNAS)
        .single();
      if (error?.code === UNIQUE_VIOLATION) {
        return error.message.includes('certificados_codigo_key') ? { kind: 'codigo_repetido' } : { kind: 'ya_existe' };
      }
      if (error) fallo('certificados.crear', error);
      return { kind: 'creado', certificado: toCertificado(data) };
    },
    async setPdfPath(id, pdfPath) {
      const { error } = await db.from('certificados').update({ pdf_path: pdfPath }).eq('id', id);
      if (error) fallo('certificados.setPdfPath', error);
    },
    async revocar(id, revocadoAt, motivo) {
      const { data, error } = await db
        .from('certificados')
        .update({ revocado: true, revocado_at: revocadoAt, revocado_motivo: motivo })
        .eq('id', id)
        .eq('revocado', false)
        .select('id')
        .maybeSingle();
      if (error) fallo('certificados.revocar', error);
      return data !== null;
    },
    async archivar(id, archivadoAt) {
      const { data, error } = await db
        .from('certificados')
        .update({ archivado_at: archivadoAt })
        .eq('id', id)
        .is('archivado_at', null)
        .select('id')
        .maybeSingle();
      if (error) fallo('certificados.archivar', error);
      return data !== null;
    },
  };
}

const BUCKET_CERTIFICADOS = 'certificados';

function archivosRepository(db: Db): ArchivosRepository {
  return {
    async subirPdf(path, contenido) {
      const { error } = await db.storage
        .from(BUCKET_CERTIFICADOS)
        .upload(path, contenido, { contentType: 'application/pdf', upsert: true });
      if (error) {
        console.error(`[storage] subirPdf: ${error.message}`);
        throw errores.baseDeDatos();
      }
    },
    async descargarPdf(path) {
      const { data, error } = await db.storage.from(BUCKET_CERTIFICADOS).download(path);
      if (error) {
        // Inexistente (404, o 400 "Object not found" en algunas versiones): el servicio lo regenera.
        const status = 'status' in error && typeof error.status === 'number' ? error.status : undefined;
        if (status === 404 || status === 400) return null;
        console.error(`[storage] descargarPdf: ${error.message}`);
        throw errores.baseDeDatos();
      }
      return new Uint8Array(await data.arrayBuffer());
    },
  };
}

// ── Fase 3: identificación de peligros ──────────────────────────────────────────────────────────────────────

const ordenCategoria = (categoria: string): number => (CATEGORIAS_PELIGRO as readonly string[]).indexOf(categoria);

const PeligroRowSchema = z.object({
  id: z.string(),
  categoria: z.enum(CATEGORIAS_PELIGRO),
  nombre: z.string(),
  orden: z.number().nullable(),
});

/** Ítems con el peligro del catálogo embebido (relación muchos-a-uno de PostgREST). */
const IdentificacionRowSchema = z.object({
  id: z.string(),
  trabajador_id: z.string(),
  curso_id: z.string(),
  area: z.string(),
  actividad: z.string(),
  observaciones: z.string().nullable(),
  created_at: z.string(),
  identificacion_items: z.array(
    z.object({
      peligro_id: z.string(),
      descripcion: z.string().nullable(),
      nivel_percibido: z.enum(NIVELES_PELIGRO),
      control_sugerido: z.string().nullable(),
      peligros_catalogo: z.object({ categoria: z.enum(CATEGORIAS_PELIGRO), nombre: z.string(), orden: z.number().nullable() }),
    }),
  ),
});

const IdentificacionConTrabajadorRowSchema = IdentificacionRowSchema.extend({
  trabajadores: z.object({ nombre: z.string(), cedula: z.string(), cargo: z.string().nullable() }),
});

const IDENTIFICACION_COLUMNAS =
  'id, trabajador_id, curso_id, area, actividad, observaciones, created_at, identificacion_items(peligro_id, descripcion, nivel_percibido, control_sugerido, peligros_catalogo(categoria, nombre, orden))' as const;

function toIdentificacion(raw: unknown): IdentificacionGuardada {
  const row = IdentificacionRowSchema.safeParse(raw);
  if (!row.success) {
    console.error('[db] identificación con forma inesperada', row.error.issues[0]);
    throw errores.baseDeDatos();
  }
  const r = row.data;
  const items = [...r.identificacion_items].sort(
    (a, b) =>
      ordenCategoria(a.peligros_catalogo.categoria) - ordenCategoria(b.peligros_catalogo.categoria) ||
      (a.peligros_catalogo.orden ?? 999) - (b.peligros_catalogo.orden ?? 999),
  );
  return {
    id: r.id,
    trabajadorId: r.trabajador_id,
    cursoId: r.curso_id,
    area: r.area,
    actividad: r.actividad,
    observaciones: r.observaciones,
    createdAt: r.created_at,
    items: items.map((i) => ({
      peligroId: i.peligro_id,
      categoria: i.peligros_catalogo.categoria,
      peligro: i.peligros_catalogo.nombre,
      descripcion: i.descripcion,
      nivelPercibido: i.nivel_percibido,
      controlSugerido: i.control_sugerido,
    })),
  };
}

function peligrosRepository(db: Db): PeligrosRepository {
  async function findIdentificacion(trabajadorId: string, cursoId: string): Promise<IdentificacionGuardada | null> {
    const { data, error } = await db
      .from('identificaciones_peligros')
      .select(IDENTIFICACION_COLUMNAS)
      .eq('trabajador_id', trabajadorId)
      .eq('curso_id', cursoId)
      .maybeSingle();
    if (error) fallo('peligros.findIdentificacion', error);
    return data && toIdentificacion(data);
  }

  return {
    async listCatalogoActivo() {
      const { data, error } = await db.from('peligros_catalogo').select('id, categoria, nombre, orden').eq('activo', true);
      if (error) fallo('peligros.listCatalogoActivo', error);
      const filas = z.array(PeligroRowSchema).safeParse(data);
      if (!filas.success) {
        console.error('[db] catálogo de peligros con forma inesperada', filas.error.issues[0]);
        throw errores.baseDeDatos();
      }
      return filas.data
        .map((f): PeligroCatalogo => ({ id: f.id, categoria: f.categoria, nombre: f.nombre, orden: f.orden }))
        .sort(
          (a, b) =>
            ordenCategoria(a.categoria) - ordenCategoria(b.categoria) ||
            (a.orden ?? 999) - (b.orden ?? 999) ||
            a.nombre.localeCompare(b.nombre, 'es'),
        );
    },
    findIdentificacion,
    async crearIdentificacion(nueva) {
      const { data, error } = await db
        .from('identificaciones_peligros')
        .insert({
          trabajador_id: nueva.trabajadorId,
          curso_id: nueva.cursoId,
          area: nueva.area,
          actividad: nueva.actividad,
          observaciones: nueva.observaciones,
        })
        .select('id')
        .single();
      // Ya registrada (doble clic u otra pestaña): `unique (trabajador_id, curso_id)`.
      if (error?.code === UNIQUE_VIOLATION) return null;
      if (error) fallo('peligros.crearIdentificacion', error);

      const items = await db.from('identificacion_items').insert(
        nueva.items.map((i) => ({
          identificacion_id: data.id,
          peligro_id: i.peligroId,
          descripcion: i.descripcion,
          nivel_percibido: i.nivelPercibido,
          control_sugerido: i.controlSugerido,
        })),
      );
      if (items.error) {
        // Sin transacciones en PostgREST: se deshace la cabecera para que el trabajador pueda reintentar.
        const borrado = await db.from('identificaciones_peligros').delete().eq('id', data.id);
        if (borrado.error) console.error(`[db] peligros.crearIdentificacion: no se pudo deshacer ${data.id}`);
        fallo('peligros.crearIdentificacion.items', items.error);
      }
      const guardada = await findIdentificacion(nueva.trabajadorId, nueva.cursoId);
      if (!guardada) throw errores.baseDeDatos();
      return guardada;
    },
    async listIdentificaciones(empresaId, cursoId) {
      const filas = await todasLasPaginas(async (desde, hasta) => {
        const { data, error } = await db
          .from('identificaciones_peligros')
          .select(`${IDENTIFICACION_COLUMNAS}, trabajadores!inner(nombre, cedula, cargo)`)
          .eq('curso_id', cursoId)
          .eq('trabajadores.empresa_id', empresaId)
          .order('created_at', { ascending: false })
          .order('id')
          .range(desde, hasta);
        if (error) fallo('peligros.listIdentificaciones', error);
        return data;
      });
      return filas.map((raw): IdentificacionConTrabajador => {
        const row = IdentificacionConTrabajadorRowSchema.safeParse(raw);
        if (!row.success) {
          console.error('[db] identificación con forma inesperada', row.error.issues[0]);
          throw errores.baseDeDatos();
        }
        return { ...toIdentificacion(raw), trabajador: row.data.trabajadores };
      });
    },
  };
}

// ── Fase 3: panel admin ─────────────────────────────────────────────────────────────────────────────────────

function adminsRepository(db: Db): AdminsRepository {
  return {
    async findActivoPorEmail(email) {
      const { data, error } = await db
        .from('admins')
        .select('id, empresa_id, email, nombre')
        .eq('email', email)
        .eq('activo', true)
        .maybeSingle();
      if (error) fallo('admins.findActivoPorEmail', error);
      return data && { id: data.id, empresaId: data.empresa_id, email: data.email, nombre: data.nombre };
    },
  };
}

function adminSesionesRepository(db: Db): AdminSesionesRepository {
  return {
    async create({ adminId, tokenHash, expiresAt }) {
      const { error } = await db.from('admin_sesiones').insert({ admin_id: adminId, token_hash: tokenHash, expires_at: expiresAt });
      if (error) fallo('adminSesiones.create', error);
    },
    async findActivaPorHash(tokenHash, ahora) {
      const { data, error } = await db
        .from('admin_sesiones')
        .select('admin_id, admins!inner(email, nombre, activo, rol, empresa_id, empresas!inner(nombre, codigo_acceso))')
        .eq('token_hash', tokenHash)
        .gt('expires_at', ahora)
        // Desactivar al admin corta sus sesiones abiertas.
        .eq('admins.activo', true)
        .maybeSingle();
      if (error) fallo('adminSesiones.findActivaPorHash', error);
      if (!data) return null;
      return {
        adminId: data.admin_id,
        email: data.admins.email,
        nombre: data.admins.nombre,
        empresaId: data.admins.empresa_id,
        empresaNombre: data.admins.empresas.nombre,
        codigoEmpresa: data.admins.empresas.codigo_acceso,
        // Un rol desconocido no da acceso a datos sensibles.
        rol: ROLES_ADMIN.find((r) => r === data.admins.rol) ?? 'consulta',
      };
    },
    async deleteByHash(tokenHash) {
      const { error } = await db.from('admin_sesiones').delete().eq('token_hash', tokenHash);
      if (error) fallo('adminSesiones.deleteByHash', error);
    },
    async deleteVencidas(adminId, ahora) {
      const { error } = await db.from('admin_sesiones').delete().eq('admin_id', adminId).lte('expires_at', ahora);
      if (error) fallo('adminSesiones.deleteVencidas', error);
    },
  };
}

function loginEventosRepository(db: Db): LoginEventosRepository {
  return {
    async registrarFallo({ claveHash, cedulaHash, cedulaMascara, motivo }, momento) {
      const { error } = await db.from('login_eventos').insert({
        clave_hash: claveHash,
        cedula_hash: cedulaHash,
        cedula_mascara: cedulaMascara,
        motivo,
        created_at: momento,
      });
      if (error) fallo('loginEventos.registrarFallo', error);
      const limite = new Date(new Date(momento).getTime() - 24 * 60 * 60 * 1000).toISOString();
      const purga = await db.from('login_eventos').delete().lt('created_at', limite);
      if (purga.error) console.error(`[db] loginEventos.purga: ${purga.error.code} ${purga.error.message}`);
    },
    async contarFallosDesde(claveHash, desde) {
      const { count, error } = await db
        .from('login_eventos')
        .select('id', { count: 'exact', head: true })
        .eq('clave_hash', claveHash)
        .gte('created_at', desde);
      if (error) fallo('loginEventos.contarFallosDesde', error);
      return count ?? 0;
    },
    async contarFallosCedulaDesde(cedulaHash, desde) {
      const { count, error } = await db
        .from('login_eventos')
        .select('id', { count: 'exact', head: true })
        .eq('cedula_hash', cedulaHash)
        .gte('created_at', desde);
      if (error) fallo('loginEventos.contarFallosCedulaDesde', error);
      return count ?? 0;
    },
  };
}

function otpEventosRepository(db: Db): OtpEventosRepository {
  return {
    async registrar(email, tipo, momento) {
      const { error } = await db.from('admin_otp_eventos').insert({ email, tipo, created_at: momento });
      if (error) fallo('otpEventos.registrar', error);
    },
    async contarDesde(email, tipo, desde) {
      const { count, error } = await db
        .from('admin_otp_eventos')
        .select('id', { count: 'exact', head: true })
        .eq('email', email)
        .eq('tipo', tipo)
        .gte('created_at', desde);
      if (error) fallo('otpEventos.contarDesde', error);
      return count ?? 0;
    },
  };
}

type ClienteAuth = (almacen?: AlmacenAuth) => Db;

/** Almacén en memoria para una sola llamada PKCE. */
function almacenEnMemoria(inicial: Readonly<Record<string, string>> = {}): AlmacenAuth & { valores: Map<string, string> } {
  const valores = new Map(Object.entries(inicial));
  return {
    valores,
    getItem: (key) => valores.get(key) ?? null,
    setItem: (key, value) => {
      valores.set(key, value);
    },
    removeItem: (key) => {
      valores.delete(key);
    },
  };
}

/** supabase-js guarda cada valor como JSON (`"<verificador>"`). */
function leerVerificador(crudo: string | null | undefined): string | null {
  if (!crudo) return null;
  try {
    const valor: unknown = JSON.parse(crudo);
    return typeof valor === 'string' && valor.length >= 43 ? valor : null;
  } catch {
    return null;
  }
}

/**
 * Código y enlace al correo con Supabase Auth (OTP por email, flujo PKCE). Cada llamada usa un cliente propio
 * (`clienteAuth`): la sesión que crea Supabase no debe quedar en el cliente de la service role. Después se revoca:
 * la identidad del admin es la cookie `sst_admin`, no una sesión de Supabase. Nada de esto se escribe en el log
 * (ni el correo, ni el código, ni el verificador).
 */
function codigoCorreoRepository(db: Db, clienteAuth: ClienteAuth): CodigoCorreoRepository {
  const cerrarSesionSupabase = async (accessToken: string, origen: string) => {
    const salida = await db.auth.admin.signOut(accessToken, 'local');
    if (salida.error) console.error(`[auth] signOut tras ${origen}: ${salida.error.message}`);
  };

  return {
    async enviar(email, redirectTo) {
      const almacen = almacenEnMemoria();
      const { error } = await clienteAuth(almacen).auth.signInWithOtp({
        email,
        options: { shouldCreateUser: true, emailRedirectTo: redirectTo },
      });
      if (error) {
        // Sin el correo en el log (dato personal).
        console.error(`[auth] signInWithOtp: ${error.status ?? ''} ${error.code ?? ''} ${error.message}`);
        return null;
      }
      // supabase-js deja el verificador en `<storageKey>-code-verifier` (y en una ranura por flujo).
      const codeVerifier = leerVerificador(almacen.valores.get(`${CLAVE_ALMACEN_AUTH}-code-verifier`));
      if (!codeVerifier) {
        console.error('[auth] signInWithOtp sin verificador PKCE: el enlace del correo no se podrá canjear');
        return null;
      }
      return { codeVerifier };
    },
    async verificar(email, codigo) {
      const { data, error } = await clienteAuth().auth.verifyOtp({ email, token: codigo, type: 'email' });
      if (error || !data.session) {
        if (error && (error.status ?? 0) >= 500) console.error(`[auth] verifyOtp: ${error.status} ${error.message}`);
        return false;
      }
      await cerrarSesionSupabase(data.session.access_token, 'verifyOtp');
      return true;
    },
    async canjearEnlace(code, codeVerifier) {
      const almacen = almacenEnMemoria({ [`${CLAVE_ALMACEN_AUTH}-code-verifier`]: JSON.stringify(codeVerifier) });
      const { data, error } = await clienteAuth(almacen).auth.exchangeCodeForSession(code);
      if (error || !data.session) {
        if (error && (error.status ?? 0) >= 500) console.error(`[auth] exchangeCodeForSession: ${error.status} ${error.message}`);
        return null;
      }
      await cerrarSesionSupabase(data.session.access_token, 'exchangeCodeForSession');
      return data.user.email?.toLowerCase() ?? null;
    },
  };
}

function enlacesAdminRepository(db: Db): EnlacesAdminRepository {
  return {
    async crear({ id, email, codeVerifier, expiresAt }, ahora) {
      const { error } = await db.from('admin_enlaces').insert({ id, email, code_verifier: codeVerifier, expires_at: expiresAt });
      if (error) fallo('enlacesAdmin.crear', error);
      const purga = await db.from('admin_enlaces').delete().lt('expires_at', ahora);
      if (purga.error) console.error(`[db] enlacesAdmin.purga: ${purga.error.code} ${purga.error.message}`);
    },
    async consumir(id, ahora) {
      // DELETE … RETURNING: si dos peticiones llegan a la vez, solo una recibe la fila.
      const { data, error } = await db
        .from('admin_enlaces')
        .delete()
        .eq('id', id)
        .gt('expires_at', ahora)
        .select('email, code_verifier')
        .maybeSingle();
      if (error) fallo('enlacesAdmin.consumir', error);
      return data && { email: data.email, codeVerifier: data.code_verifier };
    },
  };
}

function auditoriaRepository(db: Db): AuditoriaRepository {
  return {
    async registrar(entrada) {
      const { error } = await db.from('audit_log').insert({
        admin_id: entrada.adminId,
        empresa_id: entrada.empresaId,
        accion: entrada.accion,
        entidad: entrada.entidad,
        entidad_id: entrada.entidadId,
        detalle: { ...entrada.detalle },
      });
      if (error) fallo('auditoria.registrar', error);
    },
  };
}

/** UUID que no existe: sin programa, las funciones del panel devuelven a todos "sin iniciar". */
const SIN_PROGRAMA = '00000000-0000-0000-0000-000000000000';

/** Las columnas de las funciones SQL llegan como "no nulas" en los tipos generados: se validan aquí. */
const FilaCumplimientoSchema = z.object({
  trabajador_id: z.string(),
  cedula: z.string(),
  nombre: z.string(),
  cargo: z.string().nullable(),
  tipo: z.enum(TIPOS_TRABAJADOR).nullable(),
  actividades_completadas: z.number().int(),
  actividades_total: z.number().int(),
  porcentaje_video: z.coerce.number(),
  video_completado: z.boolean(),
  intentos_usados: z.number().int(),
  mejor_puntaje: z.number().int().nullable(),
  total_preguntas: z.number().int().nullable(),
  peligros: z.boolean(),
  certificado_codigo: z.string().nullable(),
  certificado_fecha: z.string().nullable(),
  certificado_revocado: z.boolean(),
  estado: z.enum(ESTADOS_TRABAJADOR),
  total: z.coerce.number().int().optional(),
});

const ResumenRowSchema = z.object({
  trabajadores: z.coerce.number().int(),
  completados: z.coerce.number().int(),
  en_progreso: z.coerce.number().int(),
  sin_iniciar: z.coerce.number().int(),
  certificados_emitidos: z.coerce.number().int(),
  certificados_revocados: z.coerce.number().int(),
});

function toFila(row: z.infer<typeof FilaCumplimientoSchema>): FilaCumplimiento {
  return {
    trabajadorId: row.trabajador_id,
    cedula: row.cedula,
    nombre: row.nombre,
    cargo: row.cargo,
    tipo: row.tipo,
    actividadesCompletadas: row.actividades_completadas,
    actividadesTotal: row.actividades_total,
    porcentajeVideo: row.porcentaje_video,
    videoCompletado: row.video_completado,
    intentosUsados: row.intentos_usados,
    mejorPuntaje: row.mejor_puntaje,
    totalPreguntas: row.total_preguntas,
    peligros: row.peligros,
    certificadoCodigo: row.certificado_codigo,
    certificadoFecha: row.certificado_fecha,
    certificadoRevocado: row.certificado_revocado,
    estado: row.estado,
  };
}

function consultasAdminRepository(db: Db): ConsultasAdminRepository {
  async function pagina(
    consulta: Parameters<ConsultasAdminRepository['listar']>[0],
    limite: number,
    offset: number,
  ): Promise<{ filas: FilaCumplimiento[]; total: number }> {
    const { data, error } = await db.rpc('admin_listar_trabajadores', {
      p_empresa_id: consulta.empresaId,
      p_programa_id: consulta.programaId ?? SIN_PROGRAMA,
      ...(consulta.buscar ? { p_buscar: consulta.buscar } : {}),
      ...(consulta.estado ? { p_estado: consulta.estado } : {}),
      ...(consulta.tipo ? { p_tipo: consulta.tipo } : {}),
      ...(consulta.formatosPendientes ? { p_formatos_pendientes: true } : {}),
      p_limite: limite,
      p_offset: offset,
    });
    if (error) fallo('consultasAdmin.listar', error);
    const filas = z.array(FilaCumplimientoSchema).safeParse(data);
    if (!filas.success) {
      console.error('[db] admin_listar_trabajadores con forma inesperada', filas.error.issues[0]);
      throw errores.baseDeDatos();
    }
    return { filas: filas.data.map(toFila), total: filas.data[0]?.total ?? 0 };
  }

  return {
    async resumen(empresaId, programaId) {
      const { data, error } = await db.rpc('admin_resumen', {
        p_empresa_id: empresaId,
        p_programa_id: programaId ?? SIN_PROGRAMA,
      });
      if (error) fallo('consultasAdmin.resumen', error);
      const fila = ResumenRowSchema.safeParse(data[0]);
      if (!fila.success) {
        console.error('[db] admin_resumen con forma inesperada', fila.error.issues[0]);
        throw errores.baseDeDatos();
      }
      const r = fila.data;
      return {
        trabajadores: r.trabajadores,
        completados: r.completados,
        enProgreso: r.en_progreso,
        sinIniciar: r.sin_iniciar,
        certificadosEmitidos: r.certificados_emitidos,
        certificadosRevocados: r.certificados_revocados,
      };
    },
    async listar(consulta) {
      if (consulta.limite !== undefined) return pagina(consulta, consulta.limite, consulta.offset ?? 0);
      // Exportación: todas las filas, en páginas de `max_rows`.
      const filas: FilaCumplimiento[] = [];
      for (let offset = 0; ; offset += PAGINA_DB) {
        const parte = await pagina(consulta, PAGINA_DB, offset);
        filas.push(...parte.filas);
        if (parte.filas.length < PAGINA_DB) return { filas, total: filas.length };
      }
    },
  };
}

// ── Programa unificado (/sst) ────────────────────────────────────────────────────────────────────────────────

/** Programa con secciones y actividades embebidas (relaciones uno-a-muchos de PostgREST). */
const ProgramaRowSchema = z.object({
  id: z.string(),
  empresa_id: z.string(),
  audiencia: z.enum(AUDIENCIAS),
  nombre: z.string(),
  proyecto: z.string().nullable(),
  version: z.number().int(),
  estado: z.enum(ESTADOS_VERSION),
  publicado_at: z.string().nullable(),
  secciones: z.array(
    z.object({
      id: z.string(),
      nombre: z.string(),
      descripcion: z.string().nullable(),
      orden: z.number().int(),
      actividades: z.array(
        z.object({
          id: z.string(),
          seccion_id: z.string(),
          codigo: z.string().nullable(),
          titulo: z.string(),
          descripcion: z.string().nullable(),
          tipo: z.string(),
          orden: z.number().int(),
          obligatoria: z.boolean(),
          config: z.record(z.string(), z.unknown()),
          curso_id: z.string().nullable(),
          depende_de: z.string().nullable(),
          formato_id: z.string().nullable(),
          clave: z.string(),
        }),
      ),
    }),
  ),
});
type ActividadRow = z.infer<typeof ProgramaRowSchema>['secciones'][number]['actividades'][number];

/** `config` (jsonb en snake_case) → contrato de `shared` (camelCase), validado por tipo. */
function toActividad(row: ActividadRow): Actividad {
  const c = row.config;
  const base = {
    id: row.id,
    seccionId: row.seccion_id,
    codigo: row.codigo,
    titulo: row.titulo,
    descripcion: row.descripcion,
    orden: row.orden,
    obligatoria: row.obligatoria,
    dependeDe: row.depende_de,
    tipo: row.tipo,
  };
  const candidata =
    row.tipo === 'formato'
      ? {
          ...base,
          config: {
            archivoUrl: c['archivo_url'],
            formato: c['formato'],
            peso: c['peso'],
            requiereFirma: c['requiere_firma'] ?? false,
            modalidad: c['modalidad'] ?? null,
            duracion: c['duracion'] ?? null,
            nombreArchivo: c['nombre_archivo'] ?? null,
          },
          formatoId: row.formato_id,
        }
      : row.tipo === 'asistencia'
        ? { ...base, config: { actividadOrigenId: c['actividad_origen_id'] } }
        : row.tipo === 'enlace'
          ? { ...base, config: { url: c['url'] } }
          : row.tipo === 'modulo'
            ? { ...base, cursoId: row.curso_id, config: { evaluacion: c['evaluacion'] ?? false, peligros: c['peligros'] ?? false } }
            : row.tipo === 'documento'
              ? {
                  ...base,
                  config: {
                    requisito: c['requisito'],
                    vigenciaDias: c['vigencia_dias'] ?? null,
                    permiteNoPosee: c['permite_no_posee'] ?? true,
                    dosis: c['dosis'] ?? null,
                  },
                }
              : { ...base, cursoId: row.curso_id };
  const actividad = ActividadSchema.safeParse(candidata);
  if (!actividad.success) {
    console.error(`[db] actividad ${row.id}: configuración inválida`, actividad.error.issues[0]);
    throw errores.baseDeDatos();
  }
  return actividad.data;
}

const RegistroActividadRowSchema = z.object({
  trabajador_id: z.string(),
  actividad_id: z.string(),
  estado: z.enum(ESTADOS_ACTIVIDAD),
  completada_at: z.string().nullable(),
});

function toRegistroActividad(row: z.infer<typeof RegistroActividadRowSchema>): RegistroActividad {
  return { trabajadorId: row.trabajador_id, actividadId: row.actividad_id, estado: row.estado, completadaAt: row.completada_at };
}

function registrosActividad(operacion: string, data: unknown): RegistroActividad[] {
  const filas = z.array(RegistroActividadRowSchema).safeParse(data);
  if (!filas.success) {
    console.error(`[db] ${operacion}: forma inesperada`, filas.error.issues[0]);
    throw errores.baseDeDatos();
  }
  return filas.data.map(toRegistroActividad);
}

const REGISTRO_ACTIVIDAD_COLUMNAS = 'trabajador_id, actividad_id, estado, completada_at' as const;
/** `.in()` viaja en la URL: los ids se piden por lotes para no superar su largo máximo. */
const LOTE_IDS = 100;

const PROGRAMA_COLUMNAS =
  'id, empresa_id, audiencia, nombre, proyecto, version, estado, publicado_at, secciones(id, nombre, descripcion, orden, actividades(id, seccion_id, codigo, titulo, descripcion, tipo, orden, obligatoria, config, curso_id, depende_de, formato_id, clave))' as const;

/** Fila de `programas` con sus secciones y actividades → programa validado (actividades en su orden). */
export function toProgramaEmpresa(data: unknown): ProgramaEmpresa {
  const row = ProgramaRowSchema.safeParse(data);
  if (!row.success) {
    console.error('[db] programa con forma inesperada', row.error.issues[0]);
    throw errores.baseDeDatos();
  }
  const secciones = [...row.data.secciones].sort((a, b) => a.orden - b.orden);
  return {
    id: row.data.id,
    empresaId: row.data.empresa_id,
    audiencia: row.data.audiencia,
    nombre: row.data.nombre,
    proyecto: row.data.proyecto,
    version: row.data.version,
    estado: row.data.estado,
    publicadoAt: row.data.publicado_at,
    claves: Object.fromEntries(secciones.flatMap((s) => s.actividades.map((a) => [a.id, a.clave] as const))),
    secciones: secciones.map((s) => ({
      id: s.id,
      nombre: s.nombre,
      descripcion: s.descripcion,
      orden: s.orden,
      actividades: [...s.actividades].sort((a, b) => a.orden - b.orden).map(toActividad),
    })),
  };
}

const AUDIENCIA_ROW = z.object({ trabajador_id: z.string(), programa_id: z.string() });

function programasRepository(db: Db, ahora: () => Date = () => new Date()): ProgramasRepository {
  return {
    async findActivoDeEmpresa(empresaId, audiencia) {
      const { data, error } = await db
        .from('programas')
        .select(PROGRAMA_COLUMNAS)
        .eq('empresa_id', empresaId)
        .eq('audiencia', audiencia)
        .eq('estado', 'publicado')
        .maybeSingle();
      if (error) fallo('programas.findActivoDeEmpresa', error);
      return data ? toProgramaEmpresa(data) : null;
    },
    async findPorId(programaId) {
      const { data, error } = await db.from('programas').select(PROGRAMA_COLUMNAS).eq('id', programaId).maybeSingle();
      if (error) fallo('programas.findPorId', error);
      return data ? toProgramaEmpresa(data) : null;
    },
    async findInscripcion(trabajadorId, audiencia) {
      const { data, error } = await db
        .from('programa_inscripciones')
        .select('programa_id')
        .eq('trabajador_id', trabajadorId)
        .eq('audiencia', audiencia)
        .maybeSingle();
      if (error) fallo('programas.findInscripcion', error);
      return data?.programa_id ?? null;
    },
    async inscribir(trabajadorId, audiencia, programaId) {
      // Idempotente: si ya estaba inscrito (o lo inscribió otra petición a la vez), conserva su versión.
      const { error } = await db
        .from('programa_inscripciones')
        .upsert({ trabajador_id: trabajadorId, audiencia, programa_id: programaId }, {
          onConflict: 'trabajador_id,audiencia',
          ignoreDuplicates: true,
        });
      if (error) fallo('programas.inscribir', error);
      const inscrito = await this.findInscripcion(trabajadorId, audiencia);
      if (!inscrito) {
        console.error('[db] programas.inscribir: la inscripción no quedó guardada');
        throw errores.baseDeDatos();
      }
      return inscrito;
    },
    async listInscripciones(empresaId, audiencia) {
      const filas = await todasLasPaginas(async (desde, hasta) => {
        const { data, error } = await db
          .from('programa_inscripciones')
          .select('trabajador_id, programa_id, trabajadores!inner(empresa_id)')
          .eq('audiencia', audiencia)
          .eq('trabajadores.empresa_id', empresaId)
          .order('trabajador_id')
          .range(desde, hasta);
        if (error) fallo('programas.listInscripciones', error);
        const parsed = z.array(AUDIENCIA_ROW).safeParse(data);
        if (!parsed.success) {
          console.error('[db] programas.listInscripciones: forma inesperada', parsed.error.issues[0]);
          throw errores.baseDeDatos();
        }
        return parsed.data;
      });
      return filas.map((f) => ({ trabajadorId: f.trabajador_id, programaId: f.programa_id }));
    },
    async listProgresoDeClaves(claves) {
      const registros: (RegistroActividad & { clave: string })[] = [];
      const Fila = RegistroActividadRowSchema.extend({ actividades: z.object({ clave: z.string() }) });
      for (let i = 0; i < claves.length; i += LOTE_IDS) {
        const lote = claves.slice(i, i + LOTE_IDS);
        const filas = await todasLasPaginas(async (desde, hasta) => {
          const { data, error } = await db
            .from('progreso_actividad')
            .select(`${REGISTRO_ACTIVIDAD_COLUMNAS}, actividades!inner(clave)`)
            .in('actividades.clave', [...lote])
            .order('id')
            .range(desde, hasta);
          if (error) fallo('programas.listProgresoDeClaves', error);
          const parsed = z.array(Fila).safeParse(data);
          if (!parsed.success) {
            console.error('[db] programas.listProgresoDeClaves: forma inesperada', parsed.error.issues[0]);
            throw errores.baseDeDatos();
          }
          return parsed.data;
        });
        registros.push(...filas.map((f) => ({ ...toRegistroActividad(f), clave: f.actividades.clave })));
      }
      return registros;
    },
    async listProgreso(trabajadorId, actividadIds) {
      if (actividadIds.length === 0) return [];
      const { data, error } = await db
        .from('progreso_actividad')
        .select(REGISTRO_ACTIVIDAD_COLUMNAS)
        .eq('trabajador_id', trabajadorId)
        .in('actividad_id', [...actividadIds]);
      if (error) fallo('programas.listProgreso', error);
      return registrosActividad('programas.listProgreso', data);
    },
    async guardarProgreso(registros) {
      if (registros.length === 0) return;
      const { error } = await db.from('progreso_actividad').upsert(
        registros.map((r) => ({
          trabajador_id: r.trabajadorId,
          actividad_id: r.actividadId,
          estado: r.estado,
          completada_at: r.completadaAt,
          updated_at: ahora().toISOString(),
        })),
        { onConflict: 'trabajador_id,actividad_id' },
      );
      if (error) fallo('programas.guardarProgreso', error);
    },
  };
}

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
    console.error('[db] video con forma inesperada', row.error.issues[0]);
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

function videosRepository(db: Db): VideosRepository {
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

// ── Versionado del contenido (0016–0017) ─────────────────────────────────────────────────────────────────────

/** `raise ... using errcode = 'P0002'` de las funciones `contenido_*`: la versión ya no es un borrador. */
const NO_ES_BORRADOR = 'P0002';
const FOREIGN_KEY_VIOLATION = '23503';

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

/** Objeto ya validado → `Json` de la base (pasa por JSON: sin `undefined` ni prototipos). */
function aJson(valor: object): NonNullable<Json> {
  const parsed: unknown = JSON.parse(JSON.stringify(valor));
  if (parsed === null || !esJson(parsed)) throw errores.baseDeDatos();
  return parsed;
}

function esJson(v: unknown): v is Json {
  if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return true;
  if (Array.isArray(v)) return v.every(esJson);
  if (typeof v === 'object') return Object.values(v).every(esJson);
  return false;
}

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

function contenidoRepository(db: Db): ContenidoRepository {
  async function insertarOpciones(preguntaId: string, p: PreguntaPayload): Promise<void> {
    if (p.tipo === 'abierta' || p.opciones.length === 0) return;
    const { error } = await db.from('opciones').insert(
      p.opciones.map((o, i) => ({
        pregunta_id: preguntaId,
        texto: o.texto,
        es_correcta: o.esCorrecta,
        grupo: p.tipo === 'grupos' ? o.grupo : null,
        orden: i + 1,
        fija: o.fija,
      })),
    );
    if (error) fallo('contenido.insertarOpciones', error);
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
      console.error(`[db] ${operacion}: no devolvió el borrador`);
      throw errores.baseDeDatos();
    }
    return id.data;
  }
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
    async catalogoActividades(empresaId) {
      const { data, error } = await db
        .from('actividades')
        .select('id, clave, tipo, titulo, codigo, descripcion, config, formato_id, secciones!inner(programas!inner(empresa_id, audiencia, version))')
        .in('tipo', ['formato', 'documento'])
        .eq('secciones.programas.empresa_id', empresaId)
        .limit(2000);
      if (error) fallo('contenido.catalogoActividades', error);
      const filas = z.array(ActividadCatalogoRowSchema).safeParse(data);
      if (!filas.success) {
        console.error('[db] contenido.catalogoActividades: forma inesperada', filas.error.issues[0]);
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
      const { error } = await db.from('formatos').update({ esquema: aJson(esquema) }).eq('id', formatoId).eq('empresa_id', empresaId);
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
    async crearPregunta(versionId, cursoId, pregunta) {
      const { data: ultima, error: errorOrden } = await db
        .from('preguntas')
        .select('orden')
        .eq('version_id', versionId)
        .order('orden', { ascending: false, nullsFirst: false })
        .limit(1)
        .maybeSingle();
      if (errorOrden) fallo('contenido.crearPregunta', errorOrden);
      const { data, error } = await db
        .from('preguntas')
        .insert({ curso_id: cursoId, version_id: versionId, orden: (ultima?.orden ?? 0) + 1, es_prueba: false, ...filaPregunta(pregunta) })
        .select('id')
        .single();
      if (error) fallo('contenido.crearPregunta', error);
      try {
        await insertarOpciones(data.id, pregunta);
      } catch (e) {
        // Sin sus opciones la pregunta quedaría inválida: se quita.
        await db.from('preguntas').delete().eq('id', data.id);
        throw e;
      }
      return data.id;
    },
    async reemplazarPregunta(preguntaId, pregunta) {
      const { error } = await db.from('preguntas').update(filaPregunta(pregunta)).eq('id', preguntaId);
      if (error) fallo('contenido.reemplazarPregunta', error);
      const { error: errorOpciones } = await db.from('opciones').delete().eq('pregunta_id', preguntaId);
      if (errorOpciones) fallo('contenido.reemplazarPregunta', errorOpciones);
      await insertarOpciones(preguntaId, pregunta);
    },
    async eliminarPregunta(preguntaId) {
      const { error: errorOpciones } = await db.from('opciones').delete().eq('pregunta_id', preguntaId);
      if (errorOpciones) fallo('contenido.eliminarPregunta', errorOpciones);
      const { error } = await db.from('preguntas').delete().eq('id', preguntaId);
      if (error) fallo('contenido.eliminarPregunta', error);
    },
    async findVersionDePregunta(preguntaId) {
      const { data, error } = await db.from('preguntas').select('version_id').eq('id', preguntaId).maybeSingle();
      if (error) fallo('contenido.findVersionDePregunta', error);
      return data?.version_id ?? null;
    },
    async ordenarPreguntas(versionId, preguntaIds) {
      const resultados = await Promise.all(
        preguntaIds.map((id, i) => db.from('preguntas').update({ orden: i + 1 }).eq('id', id).eq('version_id', versionId)),
      );
      const fallida = resultados.find((r) => r.error);
      if (fallida?.error) fallo('contenido.ordenarPreguntas', fallida.error);
    },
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
        console.error('[db] contenido.listVersionesPrograma: forma inesperada', filas.error.issues[0]);
        throw errores.baseDeDatos();
      }
      return filas.data.map(
        (f): VersionPrograma => ({
          id: f.id,
          version: f.version,
          estado: f.estado,
          nombre: f.nombre,
          publicadoAt: f.publicado_at,
          updatedAt: f.updated_at,
        }),
      );
    },
  };
}

// ── Formatos digitales (0010) ────────────────────────────────────────────────────────────────────────────────

const BUCKET_FORMATOS = 'formatos';
const FORMATO_COLUMNAS = 'id, empresa_id, codigo, titulo, proceso, version, fecha_version, esquema' as const;
const RESPUESTA_FORMATO_COLUMNAS =
  'id, trabajador_id, formato_id, datos, firma_path, pdf_path, enviado_at, hash_sha256' as const;
const DatosFormatoRowSchema = z.record(z.string(), ValorCampoSchema);

function datosDeFila(origen: string, datos: Json): DatosFormato {
  const r = DatosFormatoRowSchema.safeParse(datos);
  if (!r.success) console.error(`[db] ${origen}: datos con forma inesperada`);
  return r.success ? (r.data as DatosFormato) : {};
}

const PERFIL_COLUMNAS =
  'modalidad_vinculacion, tipo_documento, area, sede, fecha_ingreso, relacion_laboral, forma_vinculacion' as const;

function toPerfilLaboral(row: {
  modalidad_vinculacion: string | null;
  tipo_documento: string | null;
  area: string | null;
  sede: string | null;
  fecha_ingreso: string | null;
  relacion_laboral: string | null;
  forma_vinculacion: string | null;
}): PerfilLaboral {
  return {
    modalidad: MODALIDADES_VINCULACION.find((m) => m === row.modalidad_vinculacion) ?? null,
    tipoDocumento: row.tipo_documento,
    area: row.area,
    sede: row.sede,
    fechaIngreso: row.fecha_ingreso,
    relacionLaboral: row.relacion_laboral,
    formaVinculacion: row.forma_vinculacion,
  };
}

/** Perfil laboral → columnas de `trabajadores`. */
const COLUMNA_PERFIL = {
  modalidad: 'modalidad_vinculacion',
  tipoDocumento: 'tipo_documento',
  area: 'area',
  sede: 'sede',
  fechaIngreso: 'fecha_ingreso',
  relacionLaboral: 'relacion_laboral',
  formaVinculacion: 'forma_vinculacion',
} as const satisfies Record<keyof PerfilLaboral, string>;

function toFormatoDefinicion(data: {
  id: string;
  empresa_id: string;
  codigo: string;
  titulo: string;
  proceso: string;
  version: string;
  fecha_version: string;
  esquema: Json;
}): FormatoDefinicion | null {
  const esquema = EsquemaFormatoSchema.safeParse(data.esquema);
  if (!esquema.success) {
    console.error(`[db] formatos ${data.codigo}: esquema inválido`, esquema.error.issues[0]);
    return null;
  }
  return {
    id: data.id,
    empresaId: data.empresa_id,
    codigo: data.codigo,
    titulo: data.titulo,
    proceso: data.proceso,
    version: data.version,
    fechaVersion: data.fecha_version,
    esquema: esquema.data,
  };
}

function toRespuestaFormato(row: {
  id: string;
  trabajador_id: string;
  formato_id: string;
  datos: Json;
  firma_path: string | null;
  pdf_path: string;
  enviado_at: string;
  hash_sha256: string;
}): RespuestaFormato {
  return {
    id: row.id,
    trabajadorId: row.trabajador_id,
    formatoId: row.formato_id,
    datos: datosDeFila(`formatos_respuestas ${row.id}`, row.datos),
    firmaPath: row.firma_path,
    pdfPath: row.pdf_path,
    enviadoAt: row.enviado_at,
    hashSha256: row.hash_sha256,
  };
}

const esLista = (v: ValorCampo): v is readonly string[] => Array.isArray(v);

/** `DatosFormato` (strings, números, listas y {valor, cual}) → jsonb. */
function datosJson(datos: DatosFormato): { [clave: string]: Json } {
  const salida: { [clave: string]: Json } = {};
  for (const [clave, valor] of Object.entries(datos)) {
    salida[clave] =
      typeof valor === 'string' || typeof valor === 'number'
        ? valor
        : esLista(valor)
          ? [...valor]
          : valor.cual === undefined
            ? { valor: valor.valor }
            : { valor: valor.valor, cual: valor.cual };
  }
  return salida;
}

function statusDe(error: { message: string }): number | undefined {
  return 'status' in error && typeof error.status === 'number' ? error.status : undefined;
}

function formatosRepository(db: Db): FormatosRepository {
  return {
    async findFormato(id, empresaId) {
      const { data, error } = await db
        .from('formatos')
        .select(FORMATO_COLUMNAS)
        .eq('id', id)
        .eq('empresa_id', empresaId)
        .eq('activo', true)
        .maybeSingle();
      if (error) fallo('formatos.findFormato', error);
      return data ? toFormatoDefinicion(data) : null;
    },
    async findFormatoPorCodigo(empresaId, codigo) {
      const { data, error } = await db
        .from('formatos')
        .select(FORMATO_COLUMNAS)
        .eq('empresa_id', empresaId)
        .eq('codigo', codigo)
        .eq('activo', true)
        .maybeSingle();
      if (error) fallo('formatos.findFormatoPorCodigo', error);
      return data ? toFormatoDefinicion(data) : null;
    },
    async findRespuesta(trabajadorId, formatoId) {
      const { data, error } = await db
        .from('formatos_respuestas')
        .select(RESPUESTA_FORMATO_COLUMNAS)
        .eq('trabajador_id', trabajadorId)
        .eq('formato_id', formatoId)
        .maybeSingle();
      if (error) fallo('formatos.findRespuesta', error);
      return data ? toRespuestaFormato(data) : null;
    },
    async listEnviados(trabajadorId) {
      const { data, error } = await db
        .from('formatos_respuestas')
        .select('formato_id, enviado_at')
        .eq('trabajador_id', trabajadorId);
      if (error) fallo('formatos.listEnviados', error);
      return data.map((r) => ({ formatoId: r.formato_id, enviadoAt: r.enviado_at }));
    },
    async crearRespuesta(nueva) {
      const { data, error } = await db
        .from('formatos_respuestas')
        .insert({
          trabajador_id: nueva.trabajadorId,
          formato_id: nueva.formatoId,
          programa_id: nueva.programaId ?? null,
          datos: datosJson(nueva.datos),
          firma_path: nueva.firmaPath,
          pdf_path: nueva.pdfPath,
          enviado_at: nueva.enviadoAt,
          ip_hash: nueva.ipHash,
          user_agent: nueva.userAgent,
          hash_sha256: nueva.hashSha256,
        })
        .select(RESPUESTA_FORMATO_COLUMNAS)
        .single();
      if (error) {
        if (error.code === UNIQUE_VIOLATION) return 'duplicada';
        fallo('formatos.crearRespuesta', error);
      }
      return toRespuestaFormato(data);
    },
    async findPerfilLaboral(trabajadorId) {
      const { data, error } = await db.from('trabajadores').select(PERFIL_COLUMNAS).eq('id', trabajadorId).maybeSingle();
      if (error) fallo('formatos.findPerfilLaboral', error);
      return data ? toPerfilLaboral(data) : PERFIL_LABORAL_VACIO;
    },
    async completarPerfilLaboral(trabajadorId, datos) {
      // Una actualización por dato, cada una solo si la columna sigue vacía (nunca sobrescribe el perfil).
      for (const clave of Object.keys(COLUMNA_PERFIL) as (keyof PerfilLaboral)[]) {
        const valor = datos[clave];
        if (valor === undefined || valor === null) continue;
        const columna = COLUMNA_PERFIL[clave];
        const cambio: Partial<Record<(typeof COLUMNA_PERFIL)[keyof PerfilLaboral], string>> = {};
        cambio[columna] = valor;
        const { error } = await db.from('trabajadores').update(cambio).eq('id', trabajadorId).is(columna, null);
        if (error) fallo('formatos.completarPerfilLaboral', error);
      }
    },
    async respuestasPorCodigo(trabajadorId, empresaId) {
      const { data, error } = await db
        .from('formatos_respuestas')
        .select('id, datos, formatos!inner(codigo, empresa_id)')
        .eq('trabajador_id', trabajadorId)
        .eq('formatos.empresa_id', empresaId);
      if (error) fallo('formatos.respuestasPorCodigo', error);
      return new Map(data.map((r) => [r.formatos.codigo, datosDeFila(`formatos_respuestas ${r.id}`, r.datos)]));
    },
    async listRespuestasDeFormato(formatoId) {
      return todasLasPaginas(async (desde, hasta) => {
        const { data, error } = await db
          .from('formatos_respuestas')
          .select('id, trabajador_id, datos')
          .eq('formato_id', formatoId)
          .order('id')
          .range(desde, hasta);
        if (error) fallo('formatos.listRespuestasDeFormato', error);
        return data.map((r) => ({ trabajadorId: r.trabajador_id, datos: datosDeFila(`formatos_respuestas ${r.id}`, r.datos) }));
      });
    },
    async listTrabajadoresConPerfil(empresaId) {
      return todasLasPaginas(async (desde, hasta) => {
        const { data, error } = await db
          .from('trabajadores')
          .select(`id, cedula, nombre, cargo, ${PERFIL_COLUMNAS}`)
          .eq('empresa_id', empresaId)
          // La matriz es la de los trabajadores: los contratistas tienen su propio recorrido (0012).
          .eq('tipo', 'Trabajador')
          .order('nombre')
          .order('id')
          .range(desde, hasta);
        if (error) fallo('formatos.listTrabajadoresConPerfil', error);
        return data.map((r) => ({ id: r.id, cedula: r.cedula, nombre: r.nombre, cargo: r.cargo, perfil: toPerfilLaboral(r) }));
      });
    },
    async subirArchivo(path, contenido, tipo) {
      const { error } = await db.storage.from(BUCKET_FORMATOS).upload(path, contenido, { contentType: tipo, upsert: false });
      if (error) {
        console.error(`[storage] formatos.subirArchivo: ${error.message}`);
        throw errores.baseDeDatos();
      }
    },
    async descargarArchivo(path) {
      const { data, error } = await db.storage.from(BUCKET_FORMATOS).download(path);
      if (error) {
        const status = statusDe(error);
        if (status === 404 || status === 400) return null;
        console.error(`[storage] formatos.descargarArchivo: ${error.message}`);
        throw errores.baseDeDatos();
      }
      return new Uint8Array(await data.arrayBuffer());
    },
  };
}

export function createSupabaseRepositories(db: Db, clienteAuth: ClienteAuth): Repositories {
  return {
    empresas: empresasRepository(db),
    trabajadores: trabajadoresRepository(db),
    sesiones: sesionesRepository(db),
    cursos: cursosRepository(db),
    progreso: progresoRepository(db),
    evaluacion: evaluacionRepository(db),
    certificados: certificadosRepository(db),
    archivos: archivosRepository(db),
    peligros: peligrosRepository(db),
    admins: adminsRepository(db),
    adminSesiones: adminSesionesRepository(db),
    otpEventos: otpEventosRepository(db),
    loginEventos: loginEventosRepository(db),
    codigoCorreo: codigoCorreoRepository(db, clienteAuth),
    enlacesAdmin: enlacesAdminRepository(db),
    auditoria: auditoriaRepository(db),
    consultasAdmin: consultasAdminRepository(db),
    programas: programasRepository(db),
    contenido: contenidoRepository(db),
    videos: videosRepository(db),
    formatos: formatosRepository(db),
    empresasContratistas: empresasContratistasRepository(db),
    contratistas: contratistasRepository(db),
  };
}

// ── Empresas contratistas (0012) ─────────────────────────────────────────────────────────────────────────────

function empresasContratistasRepository(db: Db): EmpresasContratistasRepository {
  async function listar(empresaId: string): Promise<EmpresaContratista[]> {
    const { data, error } = await db
      .from('empresas_contratistas')
      .select('id, nombre, nit')
      .eq('empresa_id', empresaId)
      .order('nombre');
    if (error) fallo('empresasContratistas.listar', error);
    return data;
  }
  return {
    listar,
    async asegurar(empresaId, empresas) {
      if (empresas.length > 0) {
        // `ignoreDuplicates`: una empresa ya registrada conserva su nombre.
        const { error } = await db
          .from('empresas_contratistas')
          .upsert(
            empresas.map((e) => ({ empresa_id: empresaId, nombre: e.nombre, nit: e.nit })),
            { onConflict: 'empresa_id,nit', ignoreDuplicates: true },
          );
        if (error) fallo('empresasContratistas.asegurar', error);
      }
      return new Map((await listar(empresaId)).map((e) => [e.nit, e.id]));
    },
    async findDeTrabajador(trabajadorId) {
      const { data, error } = await db
        .from('trabajadores')
        .select('empresas_contratistas(id, nombre, nit)')
        .eq('id', trabajadorId)
        .maybeSingle();
      if (error) fallo('empresasContratistas.findDeTrabajador', error);
      return data?.empresas_contratistas ?? null;
    },
  };
}

// ── Requisitos documentales del contratista (0013) ──────────────────────────────────────────────────────────

const BUCKET_CONTRATISTAS = 'contratistas';
const REQUISITO_COLUMNAS =
  'trabajador_id, requisito, estado, fecha_vigencia, no_posee_motivo, novedad_at, novedad_aceptada_at, rechazo_motivo, revisado_at, enviado_at, updated_at' as const;
const ARCHIVO_COLUMNAS =
  'id, trabajador_id, requisito, dosis, fecha_dosis, path, mime, bytes, sha256, nombre_original, clave_idempotencia, created_at' as const;

const RequisitoRowSchema = z.object({
  trabajador_id: z.string(),
  requisito: z.enum(REQUISITOS_CONTRATISTA),
  estado: z.enum(ESTADOS_REQUISITO),
  fecha_vigencia: z.string().nullable(),
  no_posee_motivo: z.string().nullable(),
  novedad_at: z.string().nullable(),
  novedad_aceptada_at: z.string().nullable(),
  rechazo_motivo: z.string().nullable(),
  revisado_at: z.string().nullable(),
  enviado_at: z.string().nullable(),
  updated_at: z.string(),
});
const ArchivoRowSchema = z.object({
  id: z.string(),
  trabajador_id: z.string(),
  requisito: z.enum(REQUISITOS_CONTRATISTA),
  dosis: z.number().nullable(),
  fecha_dosis: z.string().nullable(),
  path: z.string(),
  mime: z.enum(REGLAS_DOCUMENTOS.tipos),
  bytes: z.number(),
  sha256: z.string(),
  nombre_original: z.string(),
  clave_idempotencia: z.string().nullable(),
  created_at: z.string(),
});

function filas<S extends z.ZodType>(operacion: string, schema: S, data: unknown): z.output<S>[] {
  const r = z.array(schema).safeParse(data);
  if (!r.success) {
    console.error(`[db] ${operacion}: forma inesperada`, r.error.issues[0]);
    throw errores.baseDeDatos();
  }
  return r.data;
}

function toRequisito(r: z.infer<typeof RequisitoRowSchema>): RequisitoRegistro {
  return {
    trabajadorId: r.trabajador_id,
    requisito: r.requisito,
    estado: r.estado,
    fechaVigencia: r.fecha_vigencia,
    noPoseeMotivo: r.no_posee_motivo,
    novedadAt: r.novedad_at,
    novedadAceptadaAt: r.novedad_aceptada_at,
    rechazoMotivo: r.rechazo_motivo,
    revisadoAt: r.revisado_at,
    enviadoAt: r.enviado_at,
    updatedAt: r.updated_at,
  };
}

function toArchivo(r: z.infer<typeof ArchivoRowSchema>): ArchivoContratista {
  return {
    id: r.id,
    trabajadorId: r.trabajador_id,
    requisito: r.requisito,
    dosis: r.dosis,
    fechaDosis: r.fecha_dosis,
    path: r.path,
    mime: r.mime,
    bytes: r.bytes,
    sha256: r.sha256,
    nombreOriginal: r.nombre_original,
    claveIdempotencia: r.clave_idempotencia,
    createdAt: r.created_at,
  };
}

/** Cambios del dominio → columnas (solo las presentes). */
function columnasRequisito(c: CambioRequisito): TablesUpdate<'contratista_requisitos'> {
  const fila: TablesUpdate<'contratista_requisitos'> = {};
  if (c.estado !== undefined) fila.estado = c.estado;
  if (c.fechaVigencia !== undefined) fila.fecha_vigencia = c.fechaVigencia;
  if (c.noPoseeMotivo !== undefined) fila.no_posee_motivo = c.noPoseeMotivo;
  if (c.novedadAt !== undefined) fila.novedad_at = c.novedadAt;
  if (c.novedadAceptadaAt !== undefined) fila.novedad_aceptada_at = c.novedadAceptadaAt;
  if (c.novedadAceptadaPor !== undefined) fila.novedad_aceptada_por = c.novedadAceptadaPor;
  if (c.rechazoMotivo !== undefined) fila.rechazo_motivo = c.rechazoMotivo;
  if (c.revisadoAt !== undefined) fila.revisado_at = c.revisadoAt;
  if (c.revisadoPor !== undefined) fila.revisado_por = c.revisadoPor;
  if (c.enviadoAt !== undefined) fila.enviado_at = c.enviadoAt;
  return fila;
}

function contratistasRepository(db: Db): ContratistasRepository {
  return {
    async listRequisitos(trabajadorId) {
      const { data, error } = await db.from('contratista_requisitos').select(REQUISITO_COLUMNAS).eq('trabajador_id', trabajadorId);
      if (error) fallo('contratistas.listRequisitos', error);
      return filas('contratistas.listRequisitos', RequisitoRowSchema, data).map(toRequisito);
    },
    async listArchivos(trabajadorId) {
      const { data, error } = await db
        .from('contratista_archivos')
        .select(ARCHIVO_COLUMNAS)
        .eq('trabajador_id', trabajadorId)
        .order('created_at', { ascending: false });
      if (error) fallo('contratistas.listArchivos', error);
      return filas('contratistas.listArchivos', ArchivoRowSchema, data).map(toArchivo);
    },
    async findArchivo(id) {
      const { data, error } = await db.from('contratista_archivos').select(ARCHIVO_COLUMNAS).eq('id', id).maybeSingle();
      if (error) fallo('contratistas.findArchivo', error);
      return data ? (filas('contratistas.findArchivo', ArchivoRowSchema, [data]).map(toArchivo)[0] ?? null) : null;
    },
    async guardarRequisito(trabajadorId, requisito, cambios, ahora) {
      const { data, error } = await db
        .from('contratista_requisitos')
        .upsert(
          { trabajador_id: trabajadorId, requisito, ...columnasRequisito(cambios), updated_at: ahora },
          { onConflict: 'trabajador_id,requisito' },
        )
        .select(REQUISITO_COLUMNAS)
        .single();
      if (error) fallo('contratistas.guardarRequisito', error);
      const [fila] = filas('contratistas.guardarRequisito', RequisitoRowSchema, [data]).map(toRequisito);
      if (!fila) throw errores.baseDeDatos();
      return fila;
    },
    async crearArchivo(a) {
      const { data, error } = await db
        .from('contratista_archivos')
        .insert({
          trabajador_id: a.trabajadorId,
          requisito: a.requisito,
          dosis: a.dosis,
          fecha_dosis: a.fechaDosis,
          path: a.path,
          mime: a.mime,
          bytes: a.bytes,
          sha256: a.sha256,
          nombre_original: a.nombreOriginal,
          clave_idempotencia: a.claveIdempotencia,
        })
        .select(ARCHIVO_COLUMNAS)
        .single();
      if (error?.code === UNIQUE_VIOLATION && a.claveIdempotencia !== null) return 'clave_duplicada';
      if (error) fallo('contratistas.crearArchivo', error);
      const [fila] = filas('contratistas.crearArchivo', ArchivoRowSchema, [data]).map(toArchivo);
      if (!fila) throw errores.baseDeDatos();
      return fila;
    },
    async subirArchivo(path, contenido, mime) {
      const { error } = await db.storage.from(BUCKET_CONTRATISTAS).upload(path, contenido, { contentType: mime, upsert: false });
      if (error) {
        console.error(`[storage] contratistas.subirArchivo: ${error.message}`);
        throw errores.baseDeDatos();
      }
    },
    async descartarArchivo(path) {
      const { error } = await db.storage.from(BUCKET_CONTRATISTAS).remove([path]);
      if (error) console.error(`[storage] contratistas.descartarArchivo: ${error.message}`);
    },
    async descargarArchivo(path) {
      const { data, error } = await db.storage.from(BUCKET_CONTRATISTAS).download(path);
      if (error || !data) {
        console.error(`[storage] contratistas.descargarArchivo: ${error?.message ?? 'sin datos'}`);
        return null;
      }
      return new Uint8Array(await data.arrayBuffer());
    },
    // Lecturas de toda la empresa: paginadas (PostgREST corta cada respuesta en `max_rows`, 1000 por defecto) con
    // un orden total para que las páginas no se solapen.
    async listContratistasEmpresa(empresaId) {
      const filas = await todasLasPaginas(async (desde, hasta) => {
        const { data, error } = await db
          .from('trabajadores')
          .select('id, cedula, nombre, cargo, empresas_contratistas(id, nombre, nit)')
          .eq('empresa_id', empresaId)
          .eq('tipo', 'Contratista')
          .order('nombre')
          .order('id')
          .range(desde, hasta);
        if (error) fallo('contratistas.listContratistasEmpresa', error);
        return data ?? [];
      });
      return filas.map((t) => ({
        id: t.id,
        cedula: t.cedula,
        nombre: t.nombre,
        cargo: t.cargo,
        empresaContratista: t.empresas_contratistas ?? null,
      }));
    },
    async listRequisitosEmpresa(empresaId) {
      const leidas = await todasLasPaginas(async (desde, hasta) => {
        const { data, error } = await db
          .from('contratista_requisitos')
          .select(`${REQUISITO_COLUMNAS}, trabajadores!inner(empresa_id)`)
          .eq('trabajadores.empresa_id', empresaId)
          .order('id')
          .range(desde, hasta);
        if (error) fallo('contratistas.listRequisitosEmpresa', error);
        return data ?? [];
      });
      return filas('contratistas.listRequisitosEmpresa', RequisitoRowSchema, leidas).map(toRequisito);
    },
    async listFormatosEnviados(formatoIds) {
      if (formatoIds.length === 0) return [];
      // Solo las respuestas de contratistas: TH-FOR-011 y SST-FOR-057 también los envían los trabajadores.
      const leidas = await todasLasPaginas(async (desde, hasta) => {
        const { data, error } = await db
          .from('formatos_respuestas')
          .select('trabajador_id, formato_id, trabajadores!inner(tipo)')
          .in('formato_id', [...formatoIds])
          .eq('trabajadores.tipo', 'Contratista')
          .order('id')
          .range(desde, hasta);
        if (error) fallo('contratistas.listFormatosEnviados', error);
        return data ?? [];
      });
      return leidas.map((r) => ({ trabajadorId: r.trabajador_id, formatoId: r.formato_id }));
    },
    async listCertificadosContratistas(empresaId) {
      const filas = await todasLasPaginas(async (desde, hasta) => {
        const { data, error } = await db
          .from('certificados')
          .select(`${CERTIFICADO_COLUMNAS}, programas!inner(empresa_id, audiencia)`)
          .eq('programas.empresa_id', empresaId)
          .eq('programas.audiencia', 'contratista')
          .is('archivado_at', null)
          .order('id')
          .range(desde, hasta);
        if (error) fallo('contratistas.listCertificadosContratistas', error);
        return data;
      });
      return filas.map(toCertificado);
    },
  };
}
