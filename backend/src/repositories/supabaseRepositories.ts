import type { PostgrestError } from '@supabase/supabase-js';
import { z } from 'zod';
import type { Db } from '../db/supabase.ts';
import type { Tables } from '../db/database.types.ts';
import { errores } from '../lib/errors.ts';
import type {
  ArchivosRepository,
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

/** Violación de una restricción única de Postgres. */
const UNIQUE_VIOLATION = '23505';

const CURSO_COLUMNAS =
  'id, empresa_id, titulo, subtitulo, video_url, duracion_seg, porcentaje_minimo, preguntas_por_intento, nota_minima, max_intentos, requiere_peligros' as const;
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
  | 'preguntas_por_intento'
  | 'nota_minima'
  | 'max_intentos'
  | 'requiere_peligros'
>;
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
    preguntasPorIntento: row.preguntas_por_intento,
    notaMinima: row.nota_minima,
    maxIntentos: row.max_intentos,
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
        .select('id, empresa_id, nombre')
        .eq('empresa_id', empresaId)
        .eq('cedula', cedula)
        .maybeSingle();
      if (error) fallo('trabajadores.findByEmpresaYCedula', error);
      return data && { id: data.id, empresaId: data.empresa_id, nombre: data.nombre };
    },
    async findParaCertificado(trabajadorId) {
      const { data, error } = await db
        .from('trabajadores')
        .select('id, empresa_id, nombre, cedula, cargo, tipo')
        .eq('id', trabajadorId)
        .maybeSingle();
      if (error) fallo('trabajadores.findParaCertificado', error);
      return (
        data && {
          id: data.id,
          empresaId: data.empresa_id,
          nombre: data.nombre,
          cedula: data.cedula,
          cargo: data.cargo,
          tipo: data.tipo,
        }
      );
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
    async reiniciar(trabajadorId, cursoId, updatedAt) {
      const { error } = await db
        .from('progreso_video')
        .update({ segundos_vistos: 0, max_posicion: 0, porcentaje: 0, completado_at: null, updated_at: updatedAt })
        .eq('trabajador_id', trabajadorId)
        .eq('curso_id', cursoId);
      if (error) fallo('progreso.reiniciar', error);
    },
  };
}

const INTENTO_COLUMNAS =
  'id, trabajador_id, curso_id, preguntas_ids, iniciado_at, finalizado_at, puntaje, total, aprobado, archivado' as const;

type IntentoRow = Pick<
  Tables<'intentos'>,
  'id' | 'trabajador_id' | 'curso_id' | 'preguntas_ids' | 'iniciado_at' | 'finalizado_at' | 'puntaje' | 'total' | 'aprobado' | 'archivado'
>;

function toIntento(row: IntentoRow): Intento {
  return {
    id: row.id,
    trabajadorId: row.trabajador_id,
    cursoId: row.curso_id,
    preguntasIds: row.preguntas_ids,
    iniciadoAt: row.iniciado_at,
    finalizadoAt: row.finalizado_at,
    puntaje: row.puntaje,
    total: row.total,
    aprobado: row.aprobado,
    archivado: row.archivado,
  };
}

const PREGUNTA_COLUMNAS = 'id, enunciado, opciones(id, texto, es_correcta)' as const;

function toPregunta(row: {
  id: string;
  enunciado: string;
  opciones: { id: string; texto: string; es_correcta: boolean }[];
}): PreguntaConOpciones {
  return {
    id: row.id,
    enunciado: row.enunciado,
    opciones: row.opciones.map((o) => ({ id: o.id, texto: o.texto, esCorrecta: o.es_correcta })),
  };
}

function evaluacionRepository(db: Db): EvaluacionRepository {
  return {
    async listPreguntasActivas(cursoId) {
      const { data, error } = await db
        .from('preguntas')
        .select(PREGUNTA_COLUMNAS)
        .eq('curso_id', cursoId)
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
    async crearIntento({ trabajadorId, cursoId, preguntasIds }) {
      const { data, error } = await db
        .from('intentos')
        .insert({ trabajador_id: trabajadorId, curso_id: cursoId, preguntas_ids: [...preguntasIds] })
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
        .insert(cierre.respuestas.map((r) => ({ intento_id: intentoId, pregunta_id: r.preguntaId, opcion_id: r.opcionId })));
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
}) satisfies z.ZodType<DatosCertificado>;

const CERTIFICADO_COLUMNAS =
  'id, codigo, trabajador_id, curso_id, intento_id, emitido_at, pdf_path, datos, revocado' as const;

type CertificadoRow = Pick<
  Tables<'certificados'>,
  'id' | 'codigo' | 'trabajador_id' | 'curso_id' | 'intento_id' | 'emitido_at' | 'pdf_path' | 'datos' | 'revocado'
>;

function toCertificado(row: CertificadoRow): Certificado {
  const datos = DatosCertificadoSchema.safeParse(row.datos);
  if (!datos.success) {
    console.error(`[db] certificado ${row.codigo}: datos con forma inesperada`, datos.error.issues[0]);
    throw errores.baseDeDatos();
  }
  return {
    id: row.id,
    codigo: row.codigo,
    trabajadorId: row.trabajador_id,
    cursoId: row.curso_id,
    intentoId: row.intento_id,
    emitidoAt: row.emitido_at,
    pdfPath: row.pdf_path,
    datos: datos.data,
    revocado: row.revocado,
  };
}

function certificadosRepository(db: Db): CertificadosRepository {
  return {
    async findByTrabajadorCurso(trabajadorId, cursoId) {
      const { data, error } = await db
        .from('certificados')
        .select(CERTIFICADO_COLUMNAS)
        .eq('trabajador_id', trabajadorId)
        .eq('curso_id', cursoId)
        .maybeSingle();
      if (error) fallo('certificados.findByTrabajadorCurso', error);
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
          intento_id: nuevo.intentoId,
          emitido_at: nuevo.emitidoAt,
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
        console.error(`[storage] subirPdf ${path}: ${error.message}`);
        throw errores.baseDeDatos();
      }
    },
    async descargarPdf(path) {
      const { data, error } = await db.storage.from(BUCKET_CERTIFICADOS).download(path);
      if (error) {
        // Inexistente (404, o 400 "Object not found" en algunas versiones): el servicio lo regenera.
        const status = 'status' in error && typeof error.status === 'number' ? error.status : undefined;
        if (status === 404 || status === 400) return null;
        console.error(`[storage] descargarPdf ${path}: ${error.message}`);
        throw errores.baseDeDatos();
      }
      return new Uint8Array(await data.arrayBuffer());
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
    evaluacion: evaluacionRepository(db),
    certificados: certificadosRepository(db),
    archivos: archivosRepository(db),
  };
}
