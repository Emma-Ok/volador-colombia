import type {
  EstadoTrabajador,
  FiltroEstadoTrabajador,
  FiltroInduccion,
  FiltroSituacion,
  RolAdmin,
  SituacionPersonaId,
  TipoTrabajador,
} from '@volador/shared';
import type { PerfilLaboral } from './formatos.ts';

// ── Fase 3: panel admin ─────────────────────────────────────────────────────────────────────────────────────

export interface AdminCuenta {
  readonly id: string;
  readonly empresaId: string;
  readonly email: string;
  readonly nombre: string | null;
}

/** Admin autenticado por su cookie (`c.var.admin`). Todo lo del panel se filtra por `empresaId`. */
export interface AdminSesionActiva {
  readonly adminId: string;
  readonly email: string;
  readonly nombre: string | null;
  readonly empresaId: string;
  readonly empresaNombre: string;
  readonly codigoEmpresa: string;
  /** `sst` ve los datos sensibles de los formatos; `consulta`, solo el cumplimiento. */
  readonly rol: RolAdmin;
}

export type TipoEventoOtp = 'solicitud' | 'fallo';

export interface EntradaAuditoria {
  /** `null` solo si lo hizo la propia persona (`trabajadorId`): la base exige exactamente un actor. */
  readonly adminId: string | null;
  readonly trabajadorId?: string;
  readonly empresaId: string;
  readonly accion: string;
  readonly entidad: string;
  readonly entidadId: string | null;
  readonly detalle: Readonly<Record<string, string | number | boolean | null>>;
}

/**
 * Fila de cumplimiento por persona (funciones SQL `admin_estado_personas` / `admin_listar_personas`, 0025):
 * trabajadores y contratistas, cada uno medido con el programa de su audiencia.
 */
export interface FilaCumplimiento {
  readonly trabajadorId: string;
  readonly cedula: string;
  readonly nombre: string;
  readonly cargo: string | null;
  readonly tipo: TipoTrabajador | null;
  /** Empresa contratista (solo contratistas: la BD no la deja en un trabajador). */
  readonly empresaContratista: string | null;
  /** Instante ISO del alta (`trabajadores.created_at`). */
  readonly registradoAt: string;
  /** Sin fecha de expedición (solo la marca: la fecha nunca viaja en la lista). */
  readonly sinFechaExpedicion: boolean;
  /** Versión del programa con la que se mide (la inscrita o la publicada de su audiencia). */
  readonly programaId: string | null;
  readonly actividadesCompletadas: number;
  readonly actividadesTotal: number;
  readonly porcentajeVideo: number;
  readonly videoCompletado: boolean;
  readonly intentosUsados: number;
  readonly mejorPuntaje: number | null;
  readonly totalPreguntas: number | null;
  readonly peligros: boolean;
  readonly certificadoCodigo: string | null;
  readonly certificadoFecha: string | null;
  readonly certificadoRevocado: boolean;
  readonly estado: EstadoTrabajador;
  /** Inducción en curso: 1 la primera; 2 o más, reinducción. */
  readonly ciclo: number;
  /** Último día de vigencia del certificado, `aaaa-mm-dd`. */
  readonly certificadoVenceEl: string | null;
  readonly porVencer: boolean;
  readonly situacion: SituacionPersonaId;
  /** `aaaa-mm-dd`. */
  readonly fechaRetiro: string | null;
  readonly motivoRetiro: string | null;
  readonly esPrueba: boolean;
}

export interface ConteosCumplimiento {
  readonly personas: number;
  readonly completados: number;
  readonly enProgreso: number;
  readonly sinIniciar: number;
  readonly vencidos: number;
  readonly porVencer: number;
  readonly certificadosEmitidos: number;
  readonly certificadosRevocados: number;
  readonly sinFechaExpedicion: number;
}

/** Programa publicado de cada audiencia: con él se mide a quien aún no se ha inscrito en una versión. */
export interface ProgramasPorAudiencia {
  readonly trabajador: string | null;
  readonly contratista: string | null;
}

export interface ConsultaTrabajadores {
  readonly empresaId: string;
  readonly programas: ProgramasPorAudiencia;
  readonly buscar?: string | undefined;
  readonly estado?: FiltroEstadoTrabajador | undefined;
  readonly tipo?: TipoTrabajador | undefined;
  /** Solo los que tienen algún formato digital del programa sin enviar. */
  readonly formatosPendientes?: boolean | undefined;
  /** `undefined` = solo vigentes (activas y no de prueba): el resumen y los exportes nunca lo mandan. */
  readonly situacion?: FiltroSituacion | undefined;
  /** Estado de la inducción de trabajadores y contratistas (0041). */
  readonly induccion?: FiltroInduccion | undefined;
  /** Suma a las personas de prueba activas (solo rol `sst`; el resumen y los exportes nunca lo mandan). */
  readonly incluirPrueba?: boolean | undefined;
  /** `undefined` = todas (exportación). */
  readonly limite?: number | undefined;
  readonly offset?: number | undefined;
}

export interface DatosTrabajador {
  readonly cedula: string;
  readonly nombre: string;
  readonly cargo: string | null;
  readonly tipo: TipoTrabajador;
  /** `aaaa-mm-dd`. Obligatoria al crear desde el formulario; en la importación, opcional. */
  readonly fechaExpedicion: string | null;
}

/** Fila de una importación CSV: sin `fechaExpedicion` (columna vacía o ausente) no se toca la que ya estaba. */
export type FilaImportacion = Omit<DatosTrabajador, 'fechaExpedicion'> & {
  readonly fechaExpedicion?: string | undefined;
  /** Empresa contratista (0012, solo contratistas): ya resuelta a su id; vacía no cambia la registrada. */
  readonly empresaContratistaId?: string | undefined;
  /** Perfil laboral (0011), opcional: una columna vacía no cambia el dato registrado. */
  readonly perfil?: Partial<Omit<PerfilLaboral, 'modalidad'>> | undefined;
};

export interface AdminsRepository {
  /** Admin activo con ese correo (en minúsculas), o `null`. */
  findActivoPorEmail(email: string): Promise<AdminCuenta | null>;
}

/** La sesión guardada, con sus momentos: `autenticadoEn` = cuando se validó el código (hora del Worker). */
export interface AdminSesionGuardada extends AdminSesionActiva {
  readonly autenticadoEn: string;
  readonly expiraEn: string;
}

export interface AdminSesionesRepository {
  /** `autenticadoEn` lo fija el Worker (no el `now()` de la base): la regla de 24 h compara con su mismo reloj. */
  create(input: { adminId: string; tokenHash: string; autenticadoEn: string; expiresAt: string }): Promise<void>;
  /** Sesión no vencida (`expires_at`) de un admin activo, con su empresa. */
  findActivaPorHash(tokenHash: string, ahora: string): Promise<AdminSesionGuardada | null>;
  deleteByHash(tokenHash: string): Promise<void>;
  deleteVencidas(adminId: string, ahora: string): Promise<void>;
}

/** Eventos del login por código (límite de solicitudes y de códigos fallidos por correo). */
export interface OtpEventosRepository {
  registrar(email: string, tipo: TipoEventoOtp, momento: string): Promise<void>;
  contarDesde(email: string, tipo: TipoEventoOtp, desde: string): Promise<number>;
}

/** Código de un solo uso y enlace al correo (Supabase Auth, flujo PKCE). */
export interface CodigoCorreoRepository {
  /**
   * Envía el correo (enlace a `redirectTo` y, si la plantilla lo trae, el código). Devuelve el verificador PKCE de
   * esta solicitud, o `null` si el envío falló (se registra en el log y no se propaga: la respuesta no revela nada).
   */
  enviar(email: string, redirectTo: string): Promise<{ readonly codeVerifier: string } | null>;
  /** `true` si el código es válido para ese correo. */
  verificar(email: string, codigo: string): Promise<boolean>;
  /** Canjea el `code` del enlace con su verificador. Devuelve el correo de la cuenta, o `null` si no sirve. */
  canjearEnlace(code: string, codeVerifier: string): Promise<string | null>;
}

/** Solicitud pendiente de un enlace al correo (`admin_enlaces`). */
export interface EnlaceAdmin {
  readonly email: string;
  readonly codeVerifier: string;
}

export interface EnlacesAdminRepository {
  /** Guarda la solicitud y purga las vencidas. */
  crear(input: { id: string; email: string; codeVerifier: string; expiresAt: string }, ahora: string): Promise<void>;
  /** La BORRA y la devuelve si existe y no ha vencido (un solo uso, también con peticiones simultáneas). */
  consumir(id: string, ahora: string): Promise<EnlaceAdmin | null>;
}

export interface AuditoriaRepository {
  registrar(entrada: EntradaAuditoria): Promise<void>;
}

/** Consultas agregadas del panel (funciones SQL; SOLO la service role puede ejecutarlas). */
export interface ConsultasAdminRepository {
  /** Conteos separados por tipo (siempre los dos, también en cero). */
  resumen(empresaId: string, programas: ProgramasPorAudiencia): Promise<Readonly<Record<TipoTrabajador, ConteosCumplimiento>>>;
  /** Asignadas / completadas / pendientes de la inducción de trabajadores y contratistas (0041). */
  resumenInduccion(
    empresaId: string,
    incluirPrueba?: boolean,
  ): Promise<{ readonly asignadas: number; readonly completadas: number; readonly pendientes: number }>;
  listar(consulta: ConsultaTrabajadores): Promise<{ readonly filas: readonly FilaCumplimiento[]; readonly total: number }>;
}
