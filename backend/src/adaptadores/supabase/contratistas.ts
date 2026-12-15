import { ESTADOS_REQUISITO, REGLAS_DOCUMENTOS, REQUISITOS_CONTRATISTA, esRequisitoSensible } from '@volador/shared';
import { z } from 'zod';
import type { Db } from './cliente.ts';
import type { TablesUpdate } from './database.types.ts';
import { errores } from '../../dominio/errores.ts';
import type {
  ArchivoContratista,
  CambioRequisito,
  ContratistasRepository,
  RequisitoRegistro,
  EmpresaContratista,
  EmpresasContratistasRepository,
} from '../../puertos/contratistas.ts';
import { fallo, UNIQUE_VIOLATION, todasLasPaginas } from './comun.ts';
import { CERTIFICADO_COLUMNAS, toCertificado } from './certificados.ts';
import { describirZod, log } from '../../lib/log.ts';
import { MetadatosRowSchema, aColumnaMetadatos, toMetadatos } from './contratistasMetadatos.ts';

// ── Empresas contratistas (0012) ─────────────────────────────────────────────────────────────────────────────

export function empresasContratistasRepository(db: Db): EmpresasContratistasRepository {
  async function listar(empresaId: string): Promise<EmpresaContratista[]> {
    const { data, error } = await db.from('empresas_contratistas').select('id, nombre, nit').eq('empresa_id', empresaId).order('nombre');
    if (error) fallo('empresasContratistas.listar', error);
    return data;
  }
  return {
    listar,
    async asegurar(empresaId, empresas) {
      if (empresas.length > 0) {
        // `ignoreDuplicates`: una empresa ya registrada conserva su nombre.
        const { error } = await db.from('empresas_contratistas').upsert(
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
  'id, trabajador_id, requisito, dosis, fecha_dosis, path, mime, bytes, sha256, nombre_original, clave_idempotencia, metadatos, created_at' as const;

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
  metadatos: MetadatosRowSchema,
  created_at: z.string(),
});

export function filas<S extends z.ZodType>(operacion: string, schema: S, data: unknown): z.output<S>[] {
  const r = z.array(schema).safeParse(data);
  if (!r.success) {
    log.error('db_forma_inesperada', { origen: operacion, ...describirZod(r.error) });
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
    metadatos: toMetadatos(r.requisito, r.metadatos),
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

/** ContratistasRepository: listRequisitos, listArchivos, findArchivo, guardarRequisito. */
function contratistasRepositoryGrupo1(
  db: Db,
): Pick<ContratistasRepository, 'listRequisitos' | 'listArchivos' | 'findArchivo' | 'guardarRequisito'> {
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
          {
            trabajador_id: trabajadorId,
            requisito,
            // En cada escritura: la base no admite la aptitud médica sin la marca.
            sensible: esRequisitoSensible(requisito),
            ...columnasRequisito(cambios),
            updated_at: ahora,
          },
          { onConflict: 'trabajador_id,requisito' },
        )
        .select(REQUISITO_COLUMNAS)
        .single();
      if (error) fallo('contratistas.guardarRequisito', error);
      const [fila] = filas('contratistas.guardarRequisito', RequisitoRowSchema, [data]).map(toRequisito);
      if (!fila) throw errores.baseDeDatos();
      return fila;
    },
  };
}

/** ContratistasRepository: crearArchivo, subirArchivo, descartarArchivo, descargarArchivo. */
function contratistasRepositoryGrupo2(
  db: Db,
): Pick<ContratistasRepository, 'crearArchivo' | 'subirArchivo' | 'descartarArchivo' | 'descargarArchivo'> {
  return {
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
          metadatos: aColumnaMetadatos(a.metadatos),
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
        log.error('storage_error', { operacion: 'contratistas.subirArchivo', detalle: error.message });
        throw errores.baseDeDatos();
      }
    },
    async descartarArchivo(path) {
      const { error } = await db.storage.from(BUCKET_CONTRATISTAS).remove([path]);
      if (error) log.error('storage_error', { operacion: 'contratistas.descartarArchivo', detalle: error.message });
    },
    async descargarArchivo(path) {
      const { data, error } = await db.storage.from(BUCKET_CONTRATISTAS).download(path);
      if (error || !data) {
        log.error('storage_error', { operacion: 'contratistas.descargarArchivo', detalle: error?.message ?? 'sin datos' });
        return null;
      }
      return new Uint8Array(await data.arrayBuffer());
    },
    // Lecturas de toda la empresa: paginadas (PostgREST corta cada respuesta en `max_rows`, 1000 por defecto) con
    // un orden total para que las páginas no se solapen.
  };
}

/** ContratistasRepository: listContratistasEmpresa, listRequisitosEmpresa, listFormatosEnviados. */
function contratistasRepositoryGrupo3(
  db: Db,
): Pick<ContratistasRepository, 'listContratistasEmpresa' | 'listRequisitosEmpresa' | 'listFormatosEnviados'> {
  return {
    async listContratistasEmpresa(empresaId) {
      const filas = await todasLasPaginas(async (desde, hasta) => {
        const { data, error } = await db
          .from('trabajadores')
          .select('id, cedula, nombre, cargo, empresas_contratistas(id, nombre, nit)')
          .eq('empresa_id', empresaId)
          .eq('tipo', 'Contratista')
          // KPIs, alertas, lista y CSV salen de aquí: sin retirados ni cuentas de prueba (0031).
          .eq('vigente', true)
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
  };
}

/** ContratistasRepository: listCertificadosContratistas, listClasesRiesgoEmpresa. */
function contratistasRepositoryGrupo4(db: Db): Pick<ContratistasRepository, 'listCertificadosContratistas' | 'listClasesRiesgoEmpresa'> {
  return {
    async listClasesRiesgoEmpresa(empresaId) {
      const leidas = await todasLasPaginas(async (desde, hasta) => {
        const { data, error } = await db
          .from('contratista_archivos')
          .select('trabajador_id, metadatos, trabajadores!inner(empresa_id)')
          .eq('requisito', 'arl_afiliacion')
          .eq('trabajadores.empresa_id', empresaId)
          .order('created_at')
          .order('id')
          .range(desde, hasta);
        if (error) fallo('contratistas.listClasesRiesgoEmpresa', error);
        return data;
      });
      // Del más antiguo al más nuevo: queda el último de cada persona.
      return new Map(
        leidas.flatMap((f) => {
          const clase = MetadatosRowSchema.safeParse(f.metadatos).data?.clase_riesgo;
          return clase === undefined ? [] : [[f.trabajador_id, clase] as const];
        }),
      );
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

export function contratistasRepository(db: Db): ContratistasRepository {
  return {
    ...contratistasRepositoryGrupo1(db),
    ...contratistasRepositoryGrupo2(db),
    ...contratistasRepositoryGrupo3(db),
    ...contratistasRepositoryGrupo4(db),
  };
}
