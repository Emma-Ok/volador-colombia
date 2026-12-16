import type { AvisoTrabajador, EventoAviso } from '@volador/shared';

/** Aviso para la bandeja de la persona. La `clave` evita repetirlo (única por persona). */
export interface AvisoNuevo {
  readonly empresaId: string;
  readonly trabajadorId: string;
  readonly evento: EventoAviso;
  readonly clave: string;
  /** Día (Bogotá, `aaaa-mm-dd`) en que se generó. */
  readonly dia: string;
  readonly titulo: string;
  readonly mensaje: string;
  readonly enlace: string | null;
}

/** Bandeja del trabajador y del contratista (0032). Todo se filtra por la persona de la sesión. */
export interface AvisosRepository {
  /** Los que ya existen (misma persona y clave) se ignoran. Devuelve a quién le llegó uno nuevo (una entrada por aviso). */
  crear(avisos: readonly AvisoNuevo[]): Promise<readonly string[]>;
  /** Los más recientes primero. */
  listar(trabajadorId: string, limite: number): Promise<AvisoTrabajador[]>;
  contarNoLeidos(trabajadorId: string): Promise<number>;
  /** `false` si no existe o es de otra persona. Marcar uno ya leído no cambia su fecha. */
  marcarLeido(trabajadorId: string, id: string, momento: string): Promise<boolean>;
  marcarTodos(trabajadorId: string, momento: string): Promise<void>;
}
