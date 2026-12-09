import { audienciaDeTipo } from '@volador/shared';
import type { Db } from './cliente.ts';
import type { Tables, TablesInsert, TablesUpdate } from './database.types.ts';
import type { DatosTrabajador, FilaImportacion } from '../../puertos/admin.ts';
import type { TrabajadorCertificado } from '../../puertos/certificados.ts';
import type {
  DatosListaTrabajador,
  LoginEventosRepository,
  EmpresasRepository,
  SesionesRepository,
  TrabajadoresRepository,
} from '../../puertos/acceso.ts';
import { fallo, UNIQUE_VIOLATION, todasLasPaginas } from './comun.ts';
import { log } from '../../lib/log.ts';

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

export function empresasRepository(db: Db): EmpresasRepository {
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

/** TrabajadoresRepository: findByEmpresaYCedula, findParaCertificado, findDeEmpresa, crear, actualizar. */
function trabajadoresRepositoryGrupo1(
  db: Db,
): Pick<TrabajadoresRepository, 'findByEmpresaYCedula' | 'findParaCertificado' | 'findDeEmpresa' | 'crear' | 'actualizar'> {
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
      const { data, error } = await db.from('trabajadores').select(TRABAJADOR_COLUMNAS).eq('id', trabajadorId).maybeSingle();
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
  };
}

/** TrabajadoresRepository: listCedulas, upsertMuchos, datosDeLista, contarSinFechaExpedicion. */
function trabajadoresRepositoryGrupo2(
  db: Db,
): Pick<TrabajadoresRepository, 'listCedulas' | 'upsertMuchos' | 'datosDeLista' | 'contarSinFechaExpedicion'> {
  return {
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
    async datosDeLista(empresaId, ids) {
      if (ids.length === 0) return new Map<string, DatosListaTrabajador>();
      const { data, error } = await db
        .from('trabajadores')
        .select('id, created_at, fecha_expedicion, empresas_contratistas(nombre)')
        .eq('empresa_id', empresaId)
        .in('id', [...ids]);
      if (error) fallo('trabajadores.datosDeLista', error);
      return new Map(
        data.map((f) => [
          f.id,
          {
            registradoAt: f.created_at,
            empresaContratista: f.empresas_contratistas?.nombre ?? null,
            sinFechaExpedicion: f.fecha_expedicion === null,
          },
        ]),
      );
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

export function trabajadoresRepository(db: Db): TrabajadoresRepository {
  return { ...trabajadoresRepositoryGrupo1(db), ...trabajadoresRepositoryGrupo2(db) };
}

export function sesionesRepository(db: Db): SesionesRepository {
  return {
    async create({ trabajadorId, tokenHash, expiresAt }) {
      const { error } = await db.from('sesiones').insert({ trabajador_id: trabajadorId, token_hash: tokenHash, expires_at: expiresAt });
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

export function loginEventosRepository(db: Db): LoginEventosRepository {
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
      if (purga.error) log.error('db_error', { operacion: 'loginEventos.purga', codigo: purga.error.code, detalle: purga.error.message });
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
