import type { SituacionPersona } from '@volador/shared';

export interface DatosRetiro {
  /** `aaaa-mm-dd` (Bogotá). */
  readonly fecha: string;
  readonly motivo: string;
  readonly adminId: string;
}

/**
 * Situación de las personas (0031): activa o retirada, y cuenta de prueba. Nunca borra ni cambia otra cosa.
 *
 * Quién cuenta en el panel lo define SOLO la columna generada `trabajadores.vigente` (activa y no de prueba): los
 * demás repositorios filtran por ella y ninguno repite la condición.
 */
export interface SituacionesRepository {
  /** `null` si la persona no existe o es de otra empresa. */
  find(id: string, empresaId: string): Promise<SituacionPersona | null>;
  /** `false` si ya no estaba activa (dos admins a la vez: solo uno retira). */
  retirar(id: string, empresaId: string, retiro: DatosRetiro): Promise<boolean>;
  /** Vuelve a activa y limpia el retiro (la historia queda en `audit_log`). `false` si no estaba retirada. */
  reactivar(id: string, empresaId: string): Promise<boolean>;
  /** `false` si ya tenía ese valor. */
  marcarPrueba(id: string, empresaId: string, esPrueba: boolean): Promise<boolean>;
  /** Cédulas retiradas de la empresa (la importación no las toca). */
  listCedulasRetiradas(empresaId: string): Promise<ReadonlySet<string>>;
}
