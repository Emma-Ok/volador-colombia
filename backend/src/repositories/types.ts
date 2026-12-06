/**
 * Contratos de acceso a datos. Los servicios dependen SOLO de estas interfaces: la implementación con Supabase
 * vive en `*.supabase.ts` y las pruebas usan dobles en memoria.
 */

export interface Empresa {
  readonly id: string;
  readonly nombre: string;
}

export interface Trabajador {
  readonly id: string;
  readonly empresaId: string;
  readonly nombre: string;
}

export interface SesionActiva {
  readonly trabajadorId: string;
  readonly empresaId: string;
  readonly nombre: string;
}

export interface Curso {
  readonly id: string;
  readonly empresaId: string;
  readonly titulo: string;
  readonly subtitulo: string | null;
  readonly videoUrl: string;
  readonly duracionSeg: number;
  readonly porcentajeMinimo: number;
}

export interface RegistroProgreso {
  readonly id: string;
  readonly trabajadorId: string;
  readonly cursoId: string;
  readonly segundosVistos: number;
  readonly maxPosicion: number;
  readonly porcentaje: number;
  /** ISO 8601 o `null` si aún no completa el mínimo. */
  readonly completadoAt: string | null;
  /** ISO 8601 tal como lo devuelve la base (se usa como versión en la actualización optimista). */
  readonly updatedAt: string;
}

export interface CambiosProgreso {
  readonly segundosVistos: number;
  readonly maxPosicion: number;
  readonly porcentaje: number;
  readonly completadoAt: string | null;
  readonly updatedAt: string;
}

export interface EmpresasRepository {
  findByCodigoAcceso(codigo: string): Promise<Empresa | null>;
}

export interface TrabajadoresRepository {
  findByEmpresaYCedula(empresaId: string, cedula: string): Promise<Trabajador | null>;
}

export interface SesionesRepository {
  create(input: { trabajadorId: string; tokenHash: string; expiresAt: string }): Promise<void>;
  /** Sesión vigente (expires_at > ahora) con los datos del trabajador, o `null`. */
  findActivaPorHash(tokenHash: string, ahora: string): Promise<SesionActiva | null>;
  deleteByHash(tokenHash: string): Promise<void>;
  /** Limpieza: borra las sesiones vencidas del trabajador. */
  deleteVencidas(trabajadorId: string, ahora: string): Promise<void>;
}

export interface CursosRepository {
  /** Curso activo que pertenece a la empresa, o `null` (inexistente, inactivo o de otra empresa). */
  findActivoDeEmpresa(cursoId: string, empresaId: string): Promise<Curso | null>;
  listActivosDeEmpresa(empresaId: string): Promise<readonly Curso[]>;
}

export interface ProgresoRepository {
  find(trabajadorId: string, cursoId: string): Promise<RegistroProgreso | null>;
  /** Crea el registro en cero si no existe (idempotente) y lo devuelve. */
  ensure(trabajadorId: string, cursoId: string): Promise<RegistroProgreso>;
  /**
   * Actualización optimista: solo aplica si `updated_at` sigue valiendo `versionLeida`.
   * Devuelve `null` si otro heartbeat lo cambió primero (evita sumar dos veces el mismo tiempo).
   */
  updateSiNoCambio(id: string, versionLeida: string, cambios: CambiosProgreso): Promise<RegistroProgreso | null>;
}

export interface Repositories {
  readonly empresas: EmpresasRepository;
  readonly trabajadores: TrabajadoresRepository;
  readonly sesiones: SesionesRepository;
  readonly cursos: CursosRepository;
  readonly progreso: ProgresoRepository;
}
