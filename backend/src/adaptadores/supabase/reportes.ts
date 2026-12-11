import { EstadoReporteSchema, TIPOS_FOTO_REPORTE, TIPOS_TRABAJADOR, TipoReporteSchema } from '@volador/shared';
import { z } from 'zod';
import type { Db } from './cliente.ts';
import { UNIQUE_VIOLATION, aJson, fallo } from './comun.ts';
import { reportesConfigRepository } from './reportesConfig.ts';
import { errores } from '../../dominio/errores.ts';
import { log } from '../../lib/log.ts';
import type {
  EventoReporteRegistro,
  ReporteConPersona,
  ReporteRegistro,
  ReportesDatosRepository,
  ReportesRepository,
} from '../../puertos/reportes.ts';

const BUCKET_REPORTES = 'reportes';

const COLUMNAS_REPORTE =
  'id, empresa_id, consecutivo, trabajador_id, tipo, categoria_id, lugar, sede, descripcion, foto_path, foto_mime, foto_clave, ' +
  'estado, responsable_admin_id, accion_correctiva, fecha_compromiso, cerrado_en, clave_idempotencia, created_at, updated_at, ' +
  'reporte_categorias(nombre)';
const COLUMNAS_CON_PERSONA = `${COLUMNAS_REPORTE}, trabajadores!inner(id, nombre, tipo, cargo), admins(id, nombre, email)`;

const AdminRefSchema = z.object({ id: z.uuid(), nombre: z.string().nullable(), email: z.string() });

const ReporteFilaSchema = z.object({
  id: z.uuid(),
  empresa_id: z.uuid(),
  consecutivo: z.string(),
  trabajador_id: z.uuid(),
  tipo: TipoReporteSchema,
  categoria_id: z.uuid(),
  lugar: z.string(),
  sede: z.string().nullable(),
  descripcion: z.string(),
  foto_path: z.string().nullable(),
  foto_mime: z.enum(TIPOS_FOTO_REPORTE).nullable(),
  foto_clave: z.string().nullable(),
  estado: EstadoReporteSchema,
  responsable_admin_id: z.uuid().nullable(),
  accion_correctiva: z.string().nullable(),
  fecha_compromiso: z.string().nullable(),
  cerrado_en: z.string().nullable(),
  clave_idempotencia: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  reporte_categorias: z.object({ nombre: z.string() }).nullable(),
});

const ConPersonaSchema = ReporteFilaSchema.extend({
  trabajadores: z.object({ id: z.uuid(), nombre: z.string(), tipo: z.enum(TIPOS_TRABAJADOR), cargo: z.string().nullable() }),
  admins: AdminRefSchema.nullable(),
});

function validar<T>(operacion: string, schema: z.ZodType<T>, fila: unknown): T {
  const r = schema.safeParse(fila);
  if (!r.success) {
    log.error('reporte_fila_invalida', { operacion });
    throw errores.baseDeDatos();
  }
  return r.data;
}

function aReporte(f: z.infer<typeof ReporteFilaSchema>): ReporteRegistro {
  return {
    id: f.id,
    empresaId: f.empresa_id,
    consecutivo: f.consecutivo,
    trabajadorId: f.trabajador_id,
    tipo: f.tipo,
    categoriaId: f.categoria_id,
    categoria: f.reporte_categorias?.nombre ?? '',
    lugar: f.lugar,
    sede: f.sede,
    descripcion: f.descripcion,
    fotoPath: f.foto_path,
    fotoMime: f.foto_mime,
    fotoClave: f.foto_clave,
    estado: f.estado,
    responsableAdminId: f.responsable_admin_id,
    accionCorrectiva: f.accion_correctiva,
    fechaCompromiso: f.fecha_compromiso,
    cerradoEn: f.cerrado_en,
    claveIdempotencia: f.clave_idempotencia,
    createdAt: f.created_at,
    updatedAt: f.updated_at,
  };
}

const reporteDe = (operacion: string, fila: unknown) => aReporte(validar(operacion, ReporteFilaSchema, fila));

function conPersonaDe(operacion: string, fila: unknown): ReporteConPersona {
  const f = validar(operacion, ConPersonaSchema, fila);
  return { ...aReporte(f), persona: f.trabajadores, responsable: f.admins };
}

/** Día siguiente de una fecha `aaaa-mm-dd` (límite exclusivo del filtro "hasta"). */
function diaSiguiente(fecha: string): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Medianoche de Bogotá (UTC−5, sin horario de verano) de esa fecha. */
const inicioBogota = (fecha: string) => `${fecha}T00:00:00-05:00`;

export function reportesRepository(db: Db): ReportesRepository {
  return {
    ...reportesConfigRepository(db),
    ...escrituraRepository(db),
    ...lecturaRepository(db),
    ...apoyoRepository(db),
  };
}

type Escritura = Pick<ReportesDatosRepository, 'crear' | 'guardarFoto' | 'actualizar' | 'crearEvento'>;

function escrituraRepository(db: Db): Escritura {
  return {
    async crear(nuevo) {
      const { data, error } = await db
        .from('reportes_condicion')
        .insert({
          empresa_id: nuevo.empresaId,
          trabajador_id: nuevo.trabajadorId,
          tipo: nuevo.tipo,
          categoria_id: nuevo.categoriaId,
          lugar: nuevo.lugar,
          sede: nuevo.sede,
          descripcion: nuevo.descripcion,
          clave_idempotencia: nuevo.claveIdempotencia,
        })
        .select(COLUMNAS_REPORTE)
        .single();
      if (error?.code === UNIQUE_VIOLATION) return 'clave_duplicada';
      if (error) fallo('reportes.crear', error);
      return reporteDe('reportes.crear', data);
    },
    async guardarFoto(id, foto, updatedAt) {
      const { data, error } = await db
        .from('reportes_condicion')
        .update({ foto_path: foto.path, foto_mime: foto.mime, foto_bytes: foto.bytes, foto_clave: foto.clave, updated_at: updatedAt })
        .eq('id', id)
        .is('foto_path', null)
        .select('id');
      if (error) fallo('reportes.guardarFoto', error);
      return (data ?? []).length > 0;
    },
    async actualizar(leido, cambios, updatedAt) {
      const fila = {
        ...(cambios.estado !== undefined ? { estado: cambios.estado } : {}),
        ...(cambios.responsableAdminId !== undefined ? { responsable_admin_id: cambios.responsableAdminId } : {}),
        ...(cambios.accionCorrectiva !== undefined ? { accion_correctiva: cambios.accionCorrectiva } : {}),
        ...(cambios.fechaCompromiso !== undefined ? { fecha_compromiso: cambios.fechaCompromiso } : {}),
        ...(cambios.cerradoEn !== undefined ? { cerrado_en: cambios.cerradoEn } : {}),
        updated_at: updatedAt,
      };
      const { data, error } = await db
        .from('reportes_condicion')
        .update(fila)
        .eq('id', leido.id)
        .eq('empresa_id', leido.empresaId)
        .eq('updated_at', leido.updatedAt)
        .select(COLUMNAS_REPORTE)
        .maybeSingle();
      if (error) fallo('reportes.actualizar', error);
      return data ? reporteDe('reportes.actualizar', data) : null;
    },
    async crearEvento(e) {
      const { error } = await db.from('reporte_eventos').insert({
        reporte_id: e.reporteId,
        empresa_id: e.empresaId,
        admin_id: e.adminId,
        tipo: e.tipo,
        comentario: e.comentario,
        antes: e.antes ? aJson(e.antes) : null,
        despues: e.despues ? aJson(e.despues) : null,
      });
      if (error) fallo('reportes.crearEvento', error);
    },
  };
}

type Lectura = Pick<ReportesDatosRepository, 'findPorClave' | 'findDeEmpresa' | 'listDeTrabajador' | 'listar'>;

function lecturaRepository(db: Db): Lectura {
  return {
    async findPorClave(trabajadorId, clave) {
      const { data, error } = await db
        .from('reportes_condicion')
        .select(COLUMNAS_REPORTE)
        .eq('trabajador_id', trabajadorId)
        .eq('clave_idempotencia', clave)
        .maybeSingle();
      if (error) fallo('reportes.findPorClave', error);
      return data ? reporteDe('reportes.findPorClave', data) : null;
    },
    async findDeEmpresa(id, empresaId) {
      const { data, error } = await db
        .from('reportes_condicion')
        .select(COLUMNAS_CON_PERSONA)
        .eq('id', id)
        .eq('empresa_id', empresaId)
        .maybeSingle();
      if (error) fallo('reportes.findDeEmpresa', error);
      return data ? conPersonaDe('reportes.findDeEmpresa', data) : null;
    },
    async listDeTrabajador(trabajadorId, limite) {
      const { data, error } = await db
        .from('reportes_condicion')
        .select(COLUMNAS_REPORTE)
        .eq('trabajador_id', trabajadorId)
        .order('created_at', { ascending: false })
        .limit(limite);
      if (error) fallo('reportes.listDeTrabajador', error);
      return (data ?? []).map((f) => reporteDe('reportes.listDeTrabajador', f));
    },
    async listar(empresaId, filtros, hoy) {
      const desde = (filtros.pagina - 1) * filtros.porPagina;
      let q = db
        .from('reportes_condicion')
        .select(COLUMNAS_CON_PERSONA, { count: 'exact' })
        .eq('empresa_id', empresaId)
        // Los de una persona retirada siguen visibles; los de una cuenta de prueba no (igual en `reporte_contadores`).
        .eq('trabajadores.es_prueba', false);
      if (filtros.estado) q = q.eq('estado', filtros.estado);
      if (filtros.tipo) q = q.eq('tipo', filtros.tipo);
      if (filtros.categoriaId) q = q.eq('categoria_id', filtros.categoriaId);
      if (filtros.sede) q = q.eq('sede', filtros.sede);
      if (filtros.desde) q = q.gte('created_at', inicioBogota(filtros.desde));
      if (filtros.hasta) q = q.lt('created_at', inicioBogota(diaSiguiente(filtros.hasta)));
      if (filtros.vencidos) q = q.in('estado', ['abierto', 'en_gestion']).lt('fecha_compromiso', hoy);
      const { data, error, count } = await q
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(desde, desde + filtros.porPagina - 1);
      if (error) fallo('reportes.listar', error);
      return { filas: (data ?? []).map((f) => conPersonaDe('reportes.listar', f)), total: count ?? 0 };
    },
  };
}

type Apoyo = Omit<ReportesDatosRepository, keyof Escritura | keyof Lectura>;

/** Agregados del panel, responsables, historial y fotos del bucket privado. */
function apoyoRepository(db: Db): Apoyo {
  return {
    async contadores(empresaId, hoy) {
      const { data, error } = await db.rpc('reporte_contadores', { p_empresa_id: empresaId, p_hoy: hoy }).single();
      if (error) fallo('reportes.contadores', error);
      const { abiertos, en_gestion: enGestion, vencidos, cerrados, descartados, total } = data;
      return { abiertos, enGestion, vencidos, cerrados, descartados, total };
    },
    async sedes(empresaId) {
      const { data, error } = await db.rpc('reporte_sedes', { p_empresa_id: empresaId });
      if (error) fallo('reportes.sedes', error);
      return (data ?? []).map((f) => f.sede);
    },
    async listResponsables(empresaId) {
      const { data, error } = await db
        .from('admins')
        .select('id, nombre, email')
        .eq('empresa_id', empresaId)
        .eq('activo', true)
        .eq('rol', 'sst')
        .order('email');
      if (error) fallo('reportes.listResponsables', error);
      return data ?? [];
    },
    async sedeDe(trabajadorId) {
      const { data, error } = await db.from('trabajadores').select('sede').eq('id', trabajadorId).maybeSingle();
      if (error) fallo('reportes.sedeDe', error);
      return data?.sede ?? null;
    },
    async listEventos(reporteId) {
      const { data, error } = await db
        .from('reporte_eventos')
        .select('id, reporte_id, empresa_id, admin_id, tipo, comentario, antes, despues, created_at, admins(id, nombre, email)')
        .eq('reporte_id', reporteId)
        .order('created_at');
      if (error) fallo('reportes.listEventos', error);
      return (data ?? []).map((f) => validar('reportes.listEventos', EventoFilaSchema, f));
    },
    async subirFoto(path, contenido, mime) {
      const { error } = await db.storage.from(BUCKET_REPORTES).upload(path, contenido, { contentType: mime, upsert: false });
      if (error) {
        log.error('storage_error', { operacion: 'reportes.subirFoto', detalle: error.message });
        throw errores.baseDeDatos();
      }
    },
    async descartarFoto(path) {
      const { error } = await db.storage.from(BUCKET_REPORTES).remove([path]);
      if (error) log.error('storage_error', { operacion: 'reportes.descartarFoto', detalle: error.message });
    },
    async descargarFoto(path) {
      const { data, error } = await db.storage.from(BUCKET_REPORTES).download(path);
      if (error || !data) {
        log.error('storage_error', { operacion: 'reportes.descargarFoto', detalle: error?.message ?? 'sin datos' });
        return null;
      }
      return new Uint8Array(await data.arrayBuffer());
    },
  };
}

const DetalleEventoSchema = z.record(z.string(), z.string().nullable()).nullable();

/** Fila del historial → registro (los antes/después son textos o nulos). */
const EventoFilaSchema = z
  .object({
    id: z.uuid(),
    reporte_id: z.uuid(),
    empresa_id: z.uuid(),
    admin_id: z.uuid().nullable(),
    tipo: z.enum(['creado', 'estado', 'asignacion', 'gestion', 'comentario']),
    comentario: z.string().nullable(),
    antes: DetalleEventoSchema,
    despues: DetalleEventoSchema,
    created_at: z.string(),
    admins: AdminRefSchema.nullable(),
  })
  .transform((f): EventoReporteRegistro => ({
    id: f.id,
    reporteId: f.reporte_id,
    empresaId: f.empresa_id,
    adminId: f.admin_id,
    tipo: f.tipo,
    comentario: f.comentario,
    antes: f.antes,
    despues: f.despues,
    admin: f.admins,
    createdAt: f.created_at,
  }));
