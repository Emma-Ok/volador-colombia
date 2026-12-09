import type { Audiencia } from '@volador/shared';
import type { DatosTrabajador, FilaImportacion } from './admin.ts';
import type { EmpresaCertificado, TrabajadorCertificado } from './certificados.ts';

export interface Empresa {
  readonly id: string;
  readonly nombre: string;
}

export interface Trabajador {
  readonly id: string;
  readonly empresaId: string;
  readonly nombre: string;
  /** `aaaa-mm-dd` o `null` si no está registrada (no puede ingresar). */
  readonly fechaExpedicion: string | null;
  /** 'Trabajador' | 'Contratista': su audiencia (programa y API). */
  readonly tipo: string;
}

export interface SesionActiva {
  readonly trabajadorId: string;
  readonly empresaId: string;
  readonly nombre: string;
  readonly audiencia: Audiencia;
}

export interface EmpresasRepository {
  findByCodigoAcceso(codigo: string): Promise<Empresa | null>;
  findParaCertificado(empresaId: string): Promise<EmpresaCertificado | null>;
}

/** Lo que la lista del panel agrega a cada fila de cumplimiento (lectura directa de `trabajadores`). */
export interface DatosListaTrabajador {
  /** Instante ISO del alta (`trabajadores.created_at`). */
  readonly registradoAt: string;
  readonly empresaContratista: string | null;
  readonly sinFechaExpedicion: boolean;
}

export interface TrabajadoresRepository {
  findByEmpresaYCedula(empresaId: string, cedula: string): Promise<Trabajador | null>;
  findParaCertificado(trabajadorId: string): Promise<TrabajadorCertificado | null>;
  /** Trabajador de la empresa (`null` si no existe o es de otra empresa: aislamiento del panel admin). */
  findDeEmpresa(id: string, empresaId: string): Promise<TrabajadorCertificado | null>;
  /** `cedula_duplicada` si ya existe esa cédula en la empresa (`unique (empresa_id, cedula)`). */
  crear(empresaId: string, datos: DatosTrabajador): Promise<TrabajadorCertificado | 'cedula_duplicada'>;
  actualizar(id: string, empresaId: string, cambios: Partial<DatosTrabajador>): Promise<TrabajadorCertificado | 'cedula_duplicada' | null>;
  /** Cédulas existentes de la empresa (para clasificar una importación en creados/actualizados). */
  listCedulas(empresaId: string): Promise<ReadonlySet<string>>;
  /** Inserta o actualiza por cédula (importación CSV). Una fila sin fecha no borra la fecha guardada. */
  upsertMuchos(empresaId: string, filas: readonly FilaImportacion[]): Promise<void>;
  /**
   * Datos de registro de esos ids (de la empresa) para la lista del panel: fecha de alta, empresa contratista y si
   * falta la fecha de expedición (solo la marca: la fecha nunca viaja en la lista).
   */
  datosDeLista(empresaId: string, ids: readonly string[]): Promise<ReadonlyMap<string, DatosListaTrabajador>>;
  contarSinFechaExpedicion(empresaId: string): Promise<number>;
}

export interface SesionesRepository {
  create(input: { trabajadorId: string; tokenHash: string; expiresAt: string }): Promise<void>;
  /** Sesión vigente (expires_at > ahora) con los datos del trabajador, o `null`. */
  findActivaPorHash(tokenHash: string, ahora: string): Promise<SesionActiva | null>;
  deleteByHash(tokenHash: string): Promise<void>;
  /** Limpieza: borra las sesiones vencidas del trabajador. */
  deleteVencidas(trabajadorId: string, ahora: string): Promise<void>;
}

export type MotivoFalloLogin = 'no_coincide' | 'fecha_incorrecta' | 'sin_fecha';

/** Un login fallido: sin la cédula ni la IP en claro. */
export interface FalloLogin {
  /** SHA-256 de la IP. */
  readonly claveHash: string;
  /** HMAC-SHA256 de la cédula probada (clave del backend). */
  readonly cedulaHash: string;
  /** `****0777`. */
  readonly cedulaMascara: string;
  readonly motivo: MotivoFalloLogin;
}

/** Logins fallidos del trabajador (límites anti fuerza bruta por IP y por cédula). */
export interface LoginEventosRepository {
  /** Registra un fallo y purga los de más de 24 h. */
  registrarFallo(fallo: FalloLogin, momento: string): Promise<void>;
  /** Fallos desde esa IP (SHA-256). */
  contarFallosDesde(claveHash: string, desde: string): Promise<number>;
  /** Fallos con esa cédula (HMAC), desde cualquier IP. */
  contarFallosCedulaDesde(cedulaHash: string, desde: string): Promise<number>;
}
