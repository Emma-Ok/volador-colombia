import type { EstadoTrabajador, RolAdmin, TipoTrabajador } from '@volador/shared';
import type {
  EmpresasRepository,
  TrabajadoresRepository,
  SesionesRepository,
  LoginEventosRepository,
} from './acceso.ts';
import type { CursosRepository, ProgresoRepository } from './cursos.ts';
import type { EvaluacionRepository } from './evaluacion.ts';
import type { CertificadosRepository, ArchivosRepository } from './certificados.ts';
import type { PeligrosRepository } from './peligros.ts';
import type { ProgramasRepository } from './programa.ts';
import type { VideosRepository, ContenidoRepository } from './contenido.ts';
import type { PerfilLaboral, FormatosRepository } from './formatos.ts';
import type { EmpresasContratistasRepository, ContratistasRepository } from './contratistas.ts';

/**
 * Contratos de acceso a datos. Los servicios dependen SOLO de estas interfaces: la implementación con Supabase
 * vive en `*.supabase.ts` y las pruebas usan dobles en memoria.
 */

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
  readonly adminId: string;
  readonly empresaId: string;
  readonly accion: string;
  readonly entidad: string;
  readonly entidadId: string | null;
  readonly detalle: Readonly<Record<string, string | number | boolean | null>>;
}

/** Fila de cumplimiento por trabajador (funciones SQL `admin_estado_trabajadores` / `admin_listar_trabajadores`). */
export interface FilaCumplimiento {
  readonly trabajadorId: string;
  readonly cedula: string;
  readonly nombre: string;
  readonly cargo: string | null;
  readonly tipo: TipoTrabajador | null;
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
}

export interface ConteosCumplimiento {
  readonly trabajadores: number;
  readonly completados: number;
  readonly enProgreso: number;
  readonly sinIniciar: number;
  readonly certificadosEmitidos: number;
  readonly certificadosRevocados: number;
}

export interface ConsultaTrabajadores {
  readonly empresaId: string;
  readonly programaId: string | null;
  readonly buscar?: string | undefined;
  readonly estado?: EstadoTrabajador | undefined;
  readonly tipo?: TipoTrabajador | undefined;
  /** Solo los que tienen algún formato digital del programa sin enviar. */
  readonly formatosPendientes?: boolean | undefined;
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

export interface AdminSesionesRepository {
  create(input: { adminId: string; tokenHash: string; expiresAt: string }): Promise<void>;
  /** Sesión vigente de un admin activo, con su empresa. */
  findActivaPorHash(tokenHash: string, ahora: string): Promise<AdminSesionActiva | null>;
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
  resumen(empresaId: string, programaId: string | null): Promise<ConteosCumplimiento>;
  listar(consulta: ConsultaTrabajadores): Promise<{ readonly filas: readonly FilaCumplimiento[]; readonly total: number }>;
}

export interface Repositories {
  readonly empresas: EmpresasRepository;
  readonly trabajadores: TrabajadoresRepository;
  readonly sesiones: SesionesRepository;
  readonly cursos: CursosRepository;
  readonly progreso: ProgresoRepository;
  readonly evaluacion: EvaluacionRepository;
  readonly certificados: CertificadosRepository;
  readonly archivos: ArchivosRepository;
  readonly peligros: PeligrosRepository;
  readonly admins: AdminsRepository;
  readonly adminSesiones: AdminSesionesRepository;
  readonly otpEventos: OtpEventosRepository;
  readonly loginEventos: LoginEventosRepository;
  readonly codigoCorreo: CodigoCorreoRepository;
  readonly enlacesAdmin: EnlacesAdminRepository;
  readonly auditoria: AuditoriaRepository;
  readonly consultasAdmin: ConsultasAdminRepository;
  readonly programas: ProgramasRepository;
  readonly contenido: ContenidoRepository;
  readonly videos: VideosRepository;
  readonly formatos: FormatosRepository;
  readonly empresasContratistas: EmpresasContratistasRepository;
  readonly contratistas: ContratistasRepository;
}
