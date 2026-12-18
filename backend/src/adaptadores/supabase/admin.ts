import { ROLES_ADMIN, ESTADOS_TRABAJADOR, SITUACIONES_PERSONA, TIPOS_TRABAJADOR } from '@volador/shared';
import { z } from 'zod';
import { CLAVE_ALMACEN_AUTH, type AlmacenAuth, type Db } from './cliente.ts';
import { errores } from '../../dominio/errores.ts';
import type {
  AdminSesionesRepository,
  AdminsRepository,
  AuditoriaRepository,
  CodigoCorreoRepository,
  ConsultasAdminRepository,
  ConteosCumplimiento,
  EnlacesAdminRepository,
  FilaCumplimiento,
  OtpEventosRepository,
  ProgramasPorAudiencia,
} from '../../puertos/admin.ts';
import { fallo, PAGINA_DB } from './comun.ts';
import { describirZod, log } from '../../lib/log.ts';

// ── Fase 3: panel admin ─────────────────────────────────────────────────────────────────────────────────────

export function adminsRepository(db: Db): AdminsRepository {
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

export function adminSesionesRepository(db: Db): AdminSesionesRepository {
  return {
    async create({ adminId, tokenHash, autenticadoEn, expiresAt }) {
      const { error } = await db
        .from('admin_sesiones')
        .insert({ admin_id: adminId, token_hash: tokenHash, created_at: autenticadoEn, expires_at: expiresAt });
      if (error) fallo('adminSesiones.create', error);
    },
    async findActivaPorHash(tokenHash, ahora) {
      const { data, error } = await db
        .from('admin_sesiones')
        .select(
          'admin_id, created_at, expires_at, admins!inner(email, nombre, activo, rol, empresa_id, empresas!inner(nombre, codigo_acceso))',
        )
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
        autenticadoEn: data.created_at,
        expiraEn: data.expires_at,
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

export function otpEventosRepository(db: Db): OtpEventosRepository {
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

export type ClienteAuth = (almacen?: AlmacenAuth) => Db;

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
export function codigoCorreoRepository(db: Db, clienteAuth: ClienteAuth): CodigoCorreoRepository {
  const cerrarSesionSupabase = async (accessToken: string, origen: string) => {
    const salida = await db.auth.admin.signOut(accessToken, 'local');
    if (salida.error) log.error('auth_error', { operacion: `signOut tras ${origen}`, detalle: salida.error.message });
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
        log.error('auth_error', {
          operacion: 'signInWithOtp',
          status: error.status ?? null,
          codigo: error.code ?? null,
          detalle: error.message,
        });
        return null;
      }
      // supabase-js deja el verificador en `<storageKey>-code-verifier` (y en una ranura por flujo).
      const codeVerifier = leerVerificador(almacen.valores.get(`${CLAVE_ALMACEN_AUTH}-code-verifier`));
      if (!codeVerifier) {
        log.error('auth_sin_verificador_pkce', { operacion: 'signInWithOtp' });
        return null;
      }
      return { codeVerifier };
    },
    async verificar(email, codigo) {
      const { data, error } = await clienteAuth().auth.verifyOtp({ email, token: codigo, type: 'email' });
      if (error || !data.session) {
        if (error && (error.status ?? 0) >= 500)
          log.error('auth_error', { operacion: 'verifyOtp', status: error.status ?? null, detalle: error.message });
        return false;
      }
      await cerrarSesionSupabase(data.session.access_token, 'verifyOtp');
      return true;
    },
    async canjearEnlace(code, codeVerifier) {
      const almacen = almacenEnMemoria({ [`${CLAVE_ALMACEN_AUTH}-code-verifier`]: JSON.stringify(codeVerifier) });
      const { data, error } = await clienteAuth(almacen).auth.exchangeCodeForSession(code);
      if (error || !data.session) {
        if (error && (error.status ?? 0) >= 500)
          log.error('auth_error', { operacion: 'exchangeCodeForSession', status: error.status ?? null, detalle: error.message });
        return null;
      }
      await cerrarSesionSupabase(data.session.access_token, 'exchangeCodeForSession');
      return data.user.email?.toLowerCase() ?? null;
    },
  };
}

export function enlacesAdminRepository(db: Db): EnlacesAdminRepository {
  return {
    async crear({ id, email, codeVerifier, expiresAt }, ahora) {
      const { error } = await db.from('admin_enlaces').insert({ id, email, code_verifier: codeVerifier, expires_at: expiresAt });
      if (error) fallo('enlacesAdmin.crear', error);
      const purga = await db.from('admin_enlaces').delete().lt('expires_at', ahora);
      if (purga.error) log.error('db_error', { operacion: 'enlacesAdmin.purga', codigo: purga.error.code, detalle: purga.error.message });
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

export function auditoriaRepository(db: Db): AuditoriaRepository {
  return {
    async registrar(entrada) {
      const { error } = await db.from('audit_log').insert({
        admin_id: entrada.adminId,
        trabajador_id: entrada.trabajadorId ?? null,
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
  empresa_contratista: z.string().nullable(),
  registrado_at: z.string(),
  sin_fecha_expedicion: z.boolean(),
  programa_id: z.string().nullable(),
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
  ciclo: z.number().int(),
  certificado_vence_el: z.string().nullable(),
  por_vencer: z.boolean(),
  situacion: z.enum(SITUACIONES_PERSONA),
  fecha_retiro: z.string().nullable(),
  motivo_retiro: z.string().nullable(),
  es_prueba: z.boolean(),
  total: z.coerce.number().int().optional(),
});

const ResumenRowSchema = z.object({
  tipo: z.enum(TIPOS_TRABAJADOR),
  personas: z.coerce.number().int(),
  completados: z.coerce.number().int(),
  en_progreso: z.coerce.number().int(),
  sin_iniciar: z.coerce.number().int(),
  vencidos: z.coerce.number().int(),
  por_vencer: z.coerce.number().int(),
  certificados_emitidos: z.coerce.number().int(),
  certificados_revocados: z.coerce.number().int(),
  sin_fecha_expedicion: z.coerce.number().int(),
});

const CONTEOS_VACIOS: ConteosCumplimiento = {
  personas: 0,
  completados: 0,
  enProgreso: 0,
  sinIniciar: 0,
  vencidos: 0,
  porVencer: 0,
  certificadosEmitidos: 0,
  certificadosRevocados: 0,
  sinFechaExpedicion: 0,
};

function toFila(row: z.infer<typeof FilaCumplimientoSchema>): FilaCumplimiento {
  return {
    trabajadorId: row.trabajador_id,
    cedula: row.cedula,
    nombre: row.nombre,
    cargo: row.cargo,
    tipo: row.tipo,
    empresaContratista: row.empresa_contratista,
    registradoAt: row.registrado_at,
    sinFechaExpedicion: row.sin_fecha_expedicion,
    programaId: row.programa_id,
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
    ciclo: row.ciclo,
    certificadoVenceEl: row.certificado_vence_el,
    porVencer: row.por_vencer,
    situacion: row.situacion,
    fechaRetiro: row.fecha_retiro,
    motivoRetiro: row.motivo_retiro,
    esPrueba: row.es_prueba,
  };
}

function toConteos(r: z.infer<typeof ResumenRowSchema>): ConteosCumplimiento {
  return {
    personas: r.personas,
    completados: r.completados,
    enProgreso: r.en_progreso,
    sinIniciar: r.sin_iniciar,
    vencidos: r.vencidos,
    porVencer: r.por_vencer,
    certificadosEmitidos: r.certificados_emitidos,
    certificadosRevocados: r.certificados_revocados,
    sinFechaExpedicion: r.sin_fecha_expedicion,
  };
}

/** Parámetros comunes de las funciones `admin_*_personas_ciclo` (0032). */
const programasRpc = (empresaId: string, programas: ProgramasPorAudiencia) => ({
  p_empresa_id: empresaId,
  p_programa_trabajadores: programas.trabajador ?? SIN_PROGRAMA,
  p_programa_contratistas: programas.contratista ?? SIN_PROGRAMA,
});

export function consultasAdminRepository(db: Db): ConsultasAdminRepository {
  async function pagina(
    consulta: Parameters<ConsultasAdminRepository['listar']>[0],
    limite: number,
    offset: number,
  ): Promise<{ filas: FilaCumplimiento[]; total: number }> {
    const { data, error } = await db.rpc('admin_listar_personas_ciclo', {
      ...programasRpc(consulta.empresaId, consulta.programas),
      ...(consulta.buscar ? { p_buscar: consulta.buscar } : {}),
      ...(consulta.estado ? { p_estado: consulta.estado } : {}),
      ...(consulta.tipo ? { p_tipo: consulta.tipo } : {}),
      ...(consulta.formatosPendientes ? { p_formatos_pendientes: true } : {}),
      ...(consulta.situacion ? { p_situacion: consulta.situacion } : {}),
      ...(consulta.induccion ? { p_induccion: consulta.induccion } : {}),
      ...(consulta.incluirPrueba ? { p_incluir_prueba: true } : {}),
      p_limite: limite,
      p_offset: offset,
    });
    if (error) fallo('consultasAdmin.listar', error);
    const filas = z.array(FilaCumplimientoSchema).safeParse(data);
    if (!filas.success) {
      log.error('db_forma_inesperada', { origen: 'admin_listar_personas_ciclo', ...describirZod(filas.error) });
      throw errores.baseDeDatos();
    }
    return { filas: filas.data.map(toFila), total: filas.data[0]?.total ?? 0 };
  }

  return {
    async resumenInduccion(empresaId, incluirPrueba = false) {
      const { data, error } = await db.rpc('admin_resumen_induccion', { p_empresa_id: empresaId, p_incluir_prueba: incluirPrueba });
      if (error) fallo('consultasAdmin.resumenInduccion', error);
      const fila = data[0];
      return {
        asignadas: Number(fila?.asignadas ?? 0),
        completadas: Number(fila?.completadas ?? 0),
        pendientes: Number(fila?.pendientes ?? 0),
      };
    },
    async resumen(empresaId, programas) {
      const { data, error } = await db.rpc('admin_resumen_personas_ciclo', programasRpc(empresaId, programas));
      if (error) fallo('consultasAdmin.resumen', error);
      const filas = z.array(ResumenRowSchema).safeParse(data);
      if (!filas.success) {
        log.error('db_forma_inesperada', { origen: 'admin_resumen_personas_ciclo', ...describirZod(filas.error) });
        throw errores.baseDeDatos();
      }
      const porTipo = new Map(filas.data.map((r) => [r.tipo, toConteos(r)]));
      return { Trabajador: porTipo.get('Trabajador') ?? CONTEOS_VACIOS, Contratista: porTipo.get('Contratista') ?? CONTEOS_VACIOS };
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
