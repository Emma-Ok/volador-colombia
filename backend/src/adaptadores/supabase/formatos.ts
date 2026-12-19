import { EsquemaFormatoSchema, MODALIDADES_VINCULACION, ValorCampoSchema, type DatosFormato, type ValorCampo } from '@volador/shared';
import { z } from 'zod';
import type { Db } from './cliente.ts';
import type { Json } from './database.types.ts';
import { errores } from '../../dominio/errores.ts';
import type { FormatoDefinicion, FormatosRepository, PerfilLaboral, RespuestaFormato } from '../../puertos/formatos.ts';
import { PERFIL_LABORAL_VACIO } from '../../puertos/formatos.ts';
import type { CicloDe } from './ciclos.ts';
import { fallo, UNIQUE_VIOLATION, todasLasPaginas, statusDe } from './comun.ts';
import { describirZod, log } from '../../lib/log.ts';

// ── Formatos digitales (0010) ────────────────────────────────────────────────────────────────────────────────

const BUCKET_FORMATOS = 'formatos';
const FORMATO_COLUMNAS = 'id, empresa_id, codigo, titulo, proceso, version, fecha_version, esquema' as const;
const RESPUESTA_FORMATO_COLUMNAS =
  'id, trabajador_id, formato_id, datos, firma_path, firma_tipo, pdf_path, enviado_at, hash_sha256' as const;
const DatosFormatoRowSchema = z.record(z.string(), ValorCampoSchema);

function datosDeFila(origen: string, datos: Json): DatosFormato {
  const r = DatosFormatoRowSchema.safeParse(datos);
  if (!r.success) log.error('db_forma_inesperada', { origen, ...describirZod(r.error) });
  return r.success ? (r.data as DatosFormato) : {};
}

const PERFIL_COLUMNAS = 'modalidad_vinculacion, tipo_documento, area, sede, fecha_ingreso, relacion_laboral, forma_vinculacion' as const;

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
    log.error('db_forma_inesperada', { origen: 'formatos.esquema', formato: data.codigo, ...describirZod(esquema.error) });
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
  firma_tipo: string;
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
    firmaTipo: row.firma_tipo === 'escrita' ? 'escrita' : 'trazo',
    pdfPath: row.pdf_path,
    enviadoAt: row.enviado_at,
    hashSha256: row.hash_sha256,
  };
}

const esLista = (v: ValorCampo): v is readonly string[] => Array.isArray(v);

// eslint-disable-next-line sonarjs/function-return-type -- un valor de formato es texto, número, lista u objeto: son los tipos de `Json`.
function valorJson(valor: ValorCampo): Json {
  if (typeof valor === 'string' || typeof valor === 'number') return valor;
  if (esLista(valor)) return [...valor];
  return valor.cual === undefined ? { valor: valor.valor } : { valor: valor.valor, cual: valor.cual };
}

/** `DatosFormato` (strings, números, listas y {valor, cual}) → jsonb. */
function datosJson(datos: DatosFormato): { [clave: string]: Json } {
  const salida: { [clave: string]: Json } = {};
  for (const [clave, valor] of Object.entries(datos)) {
    salida[clave] = valorJson(valor);
  }
  return salida;
}

/** FormatosRepository: findFormato, findFormatoPorCodigo, findPerfilLaboral. */
function formatosRepositoryGrupo1(db: Db): Pick<FormatosRepository, 'findFormato' | 'findFormatoPorCodigo' | 'findPerfilLaboral'> {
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
    async findPerfilLaboral(trabajadorId) {
      const { data, error } = await db.from('trabajadores').select(PERFIL_COLUMNAS).eq('id', trabajadorId).maybeSingle();
      if (error) fallo('formatos.findPerfilLaboral', error);
      return data ? toPerfilLaboral(data) : PERFIL_LABORAL_VACIO;
    },
  };
}

/** FormatosRepository: lo firmado por la persona en los ciclos que le cuentan. */
function respuestasRepository(db: Db, cicloDe: CicloDe): Pick<FormatosRepository, 'findRespuesta' | 'listEnviados' | 'crearRespuesta'> {
  return {
    async findRespuesta(trabajadorId, formatoId) {
      const { cicloFormatos } = await cicloDe(trabajadorId);
      const { data, error } = await db
        .from('formatos_respuestas')
        .select(RESPUESTA_FORMATO_COLUMNAS)
        .eq('trabajador_id', trabajadorId)
        .eq('formato_id', formatoId)
        // La más reciente de los ciclos que cuentan (la reinducción puede o no volver a pedir la firma).
        .gte('ciclo', cicloFormatos)
        .order('ciclo', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) fallo('formatos.findRespuesta', error);
      return data ? toRespuestaFormato(data) : null;
    },
    async listEnviados(trabajadorId) {
      const { cicloFormatos } = await cicloDe(trabajadorId);
      const { data, error } = await db
        .from('formatos_respuestas')
        .select('formato_id, enviado_at')
        .eq('trabajador_id', trabajadorId)
        .gte('ciclo', cicloFormatos)
        .order('ciclo');
      if (error) fallo('formatos.listEnviados', error);
      return data.map((r) => ({ formatoId: r.formato_id, enviadoAt: r.enviado_at }));
    },
    async crearRespuesta(nueva) {
      const { ciclo } = await cicloDe(nueva.trabajadorId);
      const { data, error } = await db
        .from('formatos_respuestas')
        .insert({
          trabajador_id: nueva.trabajadorId,
          formato_id: nueva.formatoId,
          ciclo,
          programa_id: nueva.programaId ?? null,
          datos: datosJson(nueva.datos),
          firma_path: nueva.firmaPath,
          firma_tipo: nueva.firmaTipo ?? 'trazo',
          firma_nombre: nueva.firmaNombre ?? null,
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
  };
}

/** FormatosRepository: completarPerfilLaboral, respuestasPorCodigo, listRespuestasDeFormato, listTrabajadoresConPerfil, subirArchivo, descargarArchivo. */
function formatosRepositoryGrupo2(
  db: Db,
): Pick<
  FormatosRepository,
  | 'completarPerfilLaboral'
  | 'respuestasPorCodigo'
  | 'listRespuestasDeFormato'
  | 'listTrabajadoresConPerfil'
  | 'subirArchivo'
  | 'descargarArchivo'
> {
  return {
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
        .eq('formatos.empresa_id', empresaId)
        // Si lo firmó en varios ciclos, queda el último.
        .order('ciclo');
      if (error) fallo('formatos.respuestasPorCodigo', error);
      return new Map(data.map((r) => [r.formatos.codigo, datosDeFila(`formatos_respuestas ${r.id}`, r.datos)]));
    },
    async listRespuestasDeFormato(formatoId) {
      return todasLasPaginas(async (desde, hasta) => {
        const { data, error } = await db
          .from('formatos_respuestas')
          .select('id, trabajador_id, datos')
          .eq('formato_id', formatoId)
          // Del ciclo más antiguo al más reciente: en la matriz queda la última respuesta de cada persona.
          .order('ciclo')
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
          .eq('vigente', true)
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
        log.error('storage_error', { operacion: 'formatos.subirArchivo', detalle: error.message });
        throw errores.baseDeDatos();
      }
    },
    async descargarArchivo(path) {
      const { data, error } = await db.storage.from(BUCKET_FORMATOS).download(path);
      if (error) {
        const status = statusDe(error);
        if (status === 404 || status === 400) return null;
        log.error('storage_error', { operacion: 'formatos.descargarArchivo', detalle: error.message });
        throw errores.baseDeDatos();
      }
      return new Uint8Array(await data.arrayBuffer());
    },
  };
}

export function formatosRepository(db: Db, cicloDe: CicloDe): FormatosRepository {
  return { ...formatosRepositoryGrupo1(db), ...respuestasRepository(db, cicloDe), ...formatosRepositoryGrupo2(db) };
}
