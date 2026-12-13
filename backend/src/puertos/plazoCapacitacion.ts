import type { Audiencia, ConfigPlazoCapacitacion, ResumenPlazos } from '@volador/shared';

export interface ConfigPlazoGuardada extends ConfigPlazoCapacitacion {
  readonly actualizadoEn: string;
}

/** Inscripción del ciclo actual de una persona, con su fecha límite (fijada al inscribir). */
export interface PlazoInscripcion {
  readonly audiencia: Audiencia;
  readonly ciclo: number;
  /** `aaaa-mm-dd` o `null` sin plazo. */
  readonly fechaLimite: string | null;
  /** Sin actividades obligatorias pendientes en su ciclo. */
  readonly completado: boolean;
}

/**
 * Plazo para completar la capacitación (0033): configuración en `empresa_ajustes` y fecha en `programa_inscripciones`.
 * Las inscripciones nuevas reciben la fecha en la base (trigger); aquí solo se aplica a las pendientes o se amplía.
 */
export interface PlazoCapacitacionRepository {
  /** `null` si la empresa aún no tiene ajustes (aplica `PLAZO_CAPACITACION_POR_DEFECTO`). */
  findConfig(empresaId: string): Promise<ConfigPlazoGuardada | null>;
  guardarConfig(empresaId: string, config: ConfigPlazoCapacitacion, adminId: string, updatedAt: string): Promise<void>;
  /** Vigentes inscritas, sin completar y sin fecha límite. */
  contarPendientesSinFecha(empresaId: string): Promise<number>;
  /** Les fija `fechaLimite` a esas mismas inscripciones. Devuelve cuántas cambió. */
  aplicarPendientes(empresaId: string, fechaLimite: string): Promise<number>;
  /** `null` si la persona no está inscrita en su ciclo actual (o no es de la empresa). */
  dePersona(empresaId: string, trabajadorId: string, hoy: string): Promise<PlazoInscripcion | null>;
  /** `false` si la inscripción ya no existe. */
  ampliar(trabajadorId: string, inscripcion: Pick<PlazoInscripcion, 'audiencia' | 'ciclo'>, fechaLimite: string): Promise<boolean>;
  /** Personas vigentes con el plazo por vencer y vencido (hoy en Bogotá). */
  resumen(empresaId: string): Promise<ResumenPlazos>;
}
