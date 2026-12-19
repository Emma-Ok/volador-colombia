import { ClaseCertificadoSchema } from '@volador/shared';
import { z } from 'zod';
import type { Db } from './cliente.ts';
import type { Tables } from './database.types.ts';
import { errores } from '../../dominio/errores.ts';
import type {
  ArchivosRepository,
  Certificado,
  CertificadosRepository,
  CreacionCertificado,
  DatosCertificado,
  NuevoCertificado,
} from '../../puertos/certificados.ts';
import type { CicloDe } from './ciclos.ts';
import { aJson, fallo, UNIQUE_VIOLATION } from './comun.ts';
import { describirZod, log } from '../../lib/log.ts';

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
  responsable_sst_cargo: z.string().nullable().optional(),
  representante_legal_cargo: z.string().nullable().optional(),
  imagenes: z
    .object({ logo: z.string().nullable(), firma_sst: z.string().nullable(), firma_representante: z.string().nullable() })
    .optional(),
  requiere_peligros: z.boolean().default(false),
  clase: ClaseCertificadoSchema.optional(),
  empresa_contratista: z.string().nullable().optional(),
  nit_contratista: z.string().nullable().optional(),
  vence_el: z.iso.date().nullable().optional(),
  programa_version: z.number().int().optional(),
  evaluacion_version: z.number().int().nullable().optional(),
  intensidad_horas: z.number().positive().optional(),
  empresa_origen: z.string().nullable().optional(),
  hash_sha256: z.string().optional(),
}) satisfies z.ZodType<DatosCertificado>;

export const CERTIFICADO_COLUMNAS =
  'id, codigo, trabajador_id, curso_id, programa_id, intento_id, ciclo, emitido_at, vence_el, pdf_path, datos, revocado, revocado_at, revocado_motivo, archivado_at, certificado_vencimientos(vence_el)' as const;

type CertificadoRow = Pick<
  Tables<'certificados'>,
  | 'id'
  | 'codigo'
  | 'trabajador_id'
  | 'curso_id'
  | 'programa_id'
  | 'intento_id'
  | 'ciclo'
  | 'emitido_at'
  | 'vence_el'
  | 'pdf_path'
  | 'datos'
  | 'revocado'
  | 'revocado_at'
  | 'revocado_motivo'
  | 'archivado_at'
> & { certificado_vencimientos: Pick<Tables<'certificado_vencimientos'>, 'vence_el'> | null };

export function toCertificado(row: CertificadoRow): Certificado {
  const datos = DatosCertificadoSchema.safeParse(row.datos);
  if (!datos.success) {
    log.error('db_forma_inesperada', { origen: 'certificados.datos', certificadoId: row.id, ...describirZod(datos.error) });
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
    // Los emitidos antes de la 0032 no llevan fecha (son inmutables): su vencimiento está aparte.
    venceEl: row.vence_el ?? row.certificado_vencimientos?.vence_el ?? null,
    ciclo: row.ciclo,
    pdfPath: row.pdf_path,
    datos: datos.data,
    revocado: row.revocado,
    revocadoAt: row.revocado_at,
    revocadoMotivo: row.revocado_motivo,
    archivadoAt: row.archivado_at,
  };
}

/** Código con consecutivo (IND-0001…): la función emite y cuenta en una sola transacción, sin huecos (0040). */
async function crearConsecutivo(db: Db, nuevo: NuevoCertificado, prefijo: string): Promise<CreacionCertificado> {
  if (!nuevo.venceEl) throw errores.baseDeDatos();
  const { data, error } = await db.rpc('certificado_emitir_consecutivo', {
    p_prefijo: prefijo,
    p_trabajador: nuevo.trabajadorId,
    p_curso: nuevo.cursoId,
    p_programa: nuevo.programaId,
    p_intento: nuevo.intentoId,
    p_emitido_at: nuevo.emitidoAt,
    p_vence_el: nuevo.venceEl,
    p_datos: aJson(nuevo.datos),
  });
  if (error) fallo('certificados.crearConsecutivo', error);
  const fila = data[0];
  if (!fila) throw errores.baseDeDatos();
  if (!fila.creado) return { kind: 'ya_existe' };
  const { data: creado, error: errorLectura } = await db.from('certificados').select(CERTIFICADO_COLUMNAS).eq('id', fila.id).single();
  if (errorLectura) fallo('certificados.crearConsecutivo', errorLectura);
  return { kind: 'creado', certificado: toCertificado(creado) };
}

/** Código aleatorio (`VC-…`): las restricciones únicas resuelven la idempotencia y las colisiones. */
async function crearAleatorio(db: Db, { ciclo }: { readonly ciclo: number }, nuevo: NuevoCertificado): Promise<CreacionCertificado> {
  const { data, error } = await db
    .from('certificados')
    .insert({
      codigo: nuevo.codigo ?? '',
      trabajador_id: nuevo.trabajadorId,
      curso_id: nuevo.cursoId,
      programa_id: nuevo.programaId,
      intento_id: nuevo.intentoId,
      ciclo,
      emitido_at: nuevo.emitidoAt,
      vence_el: nuevo.venceEl ?? null,
      datos: aJson(nuevo.datos),
    })
    .select(CERTIFICADO_COLUMNAS)
    .single();
  if (error?.code === UNIQUE_VIOLATION) {
    return error.message.includes('certificados_codigo_key') ? { kind: 'codigo_repetido' } : { kind: 'ya_existe' };
  }
  if (error) fallo('certificados.crear', error);
  return { kind: 'creado', certificado: toCertificado(data) };
}

export function certificadosRepository(db: Db, cicloDe: CicloDe): CertificadosRepository {
  return {
    async findByTrabajadorPrograma(trabajadorId, programaId) {
      const { ciclo } = await cicloDe(trabajadorId);
      const { data, error } = await db
        .from('certificados')
        .select(CERTIFICADO_COLUMNAS)
        .eq('trabajador_id', trabajadorId)
        .eq('programa_id', programaId)
        .eq('ciclo', ciclo)
        .is('archivado_at', null)
        .maybeSingle();
      if (error) fallo('certificados.findByTrabajadorPrograma', error);
      return data && toCertificado(data);
    },
    async listDeTrabajador(trabajadorId) {
      const { data, error } = await db
        .from('certificados')
        .select(CERTIFICADO_COLUMNAS)
        .eq('trabajador_id', trabajadorId)
        .order('emitido_at', { ascending: false });
      if (error) fallo('certificados.listDeTrabajador', error);
      return data.map(toCertificado);
    },
    async findByCodigo(codigo) {
      const { data, error } = await db.from('certificados').select(CERTIFICADO_COLUMNAS).eq('codigo', codigo).maybeSingle();
      if (error) fallo('certificados.findByCodigo', error);
      return data && toCertificado(data);
    },
    async crear(nuevo) {
      return nuevo.prefijoConsecutivo
        ? crearConsecutivo(db, nuevo, nuevo.prefijoConsecutivo)
        : crearAleatorio(db, await cicloDe(nuevo.trabajadorId), nuevo);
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

export function archivosRepository(db: Db): ArchivosRepository {
  return {
    async subirPdf(path, contenido) {
      const { error } = await db.storage
        .from(BUCKET_CERTIFICADOS)
        .upload(path, contenido, { contentType: 'application/pdf', upsert: true });
      if (error) {
        log.error('storage_error', { operacion: 'certificados.subirPdf', detalle: error.message });
        throw errores.baseDeDatos();
      }
    },
    async descargarPdf(path) {
      const { data, error } = await db.storage.from(BUCKET_CERTIFICADOS).download(path);
      if (error) {
        // Inexistente (404, o 400 "Object not found" en algunas versiones): el servicio lo regenera.
        const status = 'status' in error && typeof error.status === 'number' ? error.status : undefined;
        if (status === 404 || status === 400) return null;
        log.error('storage_error', { operacion: 'certificados.descargarPdf', detalle: error.message });
        throw errores.baseDeDatos();
      }
      return new Uint8Array(await data.arrayBuffer());
    },
  };
}
