
export interface Curso {
  readonly id: string;
  readonly empresaId: string;
  readonly titulo: string;
  readonly subtitulo: string | null;
  /** Video propio del curso (`null` en los cursos nuevos: el módulo le asigna uno). */
  readonly videoUrl: string | null;
  /** Video de Cloudflare Stream asignado y listo (0018): tiene prioridad sobre `videoUrl`. */
  readonly streamId: string | null;
  /** Video asignado (aunque aún no esté listo). */
  readonly videoId: string | null;
  readonly duracionSeg: number | null;
  readonly porcentajeMinimo: number;
  /** Paso 3 (identificación de peligros, Fase 3). */
  readonly requierePeligros: boolean;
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
  /** Deja el video en cero (agotó los intentos sin aprobar). `updatedAt` es el nuevo ancla del heartbeat. */
  reiniciar(trabajadorId: string, cursoId: string, updatedAt: string): Promise<void>;
  /** Registros del trabajador en varios cursos (estado de las actividades de video del programa). */
  listDeTrabajador(trabajadorId: string, cursoIds: readonly string[]): Promise<readonly RegistroProgreso[]>;
}
