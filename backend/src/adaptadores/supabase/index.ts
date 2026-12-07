import {
  ESTADOS_REQUISITO,
  REGLAS_DOCUMENTOS,
  REQUISITOS_CONTRATISTA,
  EsquemaFormatoSchema,
  MODALIDADES_VINCULACION,
  ROLES_ADMIN,
  ValorCampoSchema,
  ESTADOS_TRABAJADOR,
  TIPOS_TRABAJADOR,
  type DatosFormato,
  type ValorCampo,
} from '@volador/shared';
import { z } from 'zod';
import { CLAVE_ALMACEN_AUTH, type AlmacenAuth, type Db } from './cliente.ts';
import type { Json, TablesUpdate } from './database.types.ts';
import { errores } from '../../lib/errors.ts';
import type {
  ArchivoContratista,
  CambioRequisito,
  ContratistasRepository,
  RequisitoRegistro,
  AdminSesionesRepository,
  AdminsRepository,
  AuditoriaRepository,
  CodigoCorreoRepository,
  ConsultasAdminRepository,
  EmpresaContratista,
  EmpresasContratistasRepository,
  EnlacesAdminRepository,
  FilaCumplimiento,
  OtpEventosRepository,
  FormatoDefinicion,
  FormatosRepository,
  PerfilLaboral,
  RespuestaFormato,
  Repositories,
} from '../../puertos/index.ts';
import { PERFIL_LABORAL_VACIO } from '../../puertos/index.ts';
import { fallo, UNIQUE_VIOLATION, PAGINA_DB, todasLasPaginas, statusDe } from './comun.ts';
import { empresasRepository, trabajadoresRepository, sesionesRepository, loginEventosRepository } from './acceso.ts';
import { cursosRepository, progresoRepository } from './cursos.ts';
import { evaluacionRepository } from './evaluacion.ts';
import { CERTIFICADO_COLUMNAS, toCertificado, certificadosRepository, archivosRepository } from './certificados.ts';
import { peligrosRepository } from './peligros.ts';
import { programasRepository } from './programa.ts';
import { contenidoRepository } from './contenido.ts';
import { videosRepository } from './videos.ts';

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

export function filas<S extends z.ZodType>(operacion: string, schema: S, data: unknown): z.output<S>[] {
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
