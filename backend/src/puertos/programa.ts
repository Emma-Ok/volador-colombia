import type { Audiencia, EstadoActividadValor, EstadoVersion, FormularioAsistencia, Programa } from '@volador/shared';

// ── Programa unificado (`/sst`) ──────────────────────────────────────────────────────────────────────────────

/** Programa activo de la empresa con sus secciones y actividades (orden de la base). */
export interface ProgramaEmpresa extends Programa {
  readonly empresaId: string;
  readonly audiencia: Audiencia;
  /** Versión (0016): 1, 2…; los programas anteriores al versionado quedan en 0, -1… */
  readonly version: number;
  readonly estado: EstadoVersion;
  /** Horas del certificado de esta versión (0040; solo el programa de inducción). */
  readonly intensidadHoras?: number | null | undefined;
  readonly publicadoAt: string | null;
  /** Actividad → su clave, la misma en todas las versiones (panel y exportación). */
  readonly claves: Readonly<Record<string, string>>;
  /** Actividad (módulo) → su formulario de asistencia, si lo tiene (0034). Con las respuestas: nunca va al trabajador. */
  readonly formularios: Readonly<Record<string, FormularioAsistencia>>;
}

/** Fila de `progreso_actividad`. */
export interface RegistroActividad {
  readonly trabajadorId: string;
  readonly actividadId: string;
  readonly estado: EstadoActividadValor;
  readonly completadaAt: string | null;
}

export interface ProgramasRepository {
  /** Versión publicada del programa de la empresa para esa audiencia (una por empresa y audiencia). */
  findActivoDeEmpresa(empresaId: string, audiencia: Audiencia): Promise<ProgramaEmpresa | null>;
  /** Cualquier versión (borrador, publicada o archivada) por id. */
  findPorId(programaId: string): Promise<ProgramaEmpresa | null>;
  /** Versión del programa en la que está inscrito el trabajador (`null` si aún no entró). */
  findInscripcion(trabajadorId: string, audiencia: Audiencia): Promise<string | null>;
  /** Inscribe al trabajador en esa versión si no lo estaba (idempotente) y devuelve la que quedó. */
  inscribir(trabajadorId: string, audiencia: Audiencia, programaId: string): Promise<string>;
  /** Inscripciones de la empresa en esa audiencia (panel: cada quien con su versión). */
  listInscripciones(
    empresaId: string,
    audiencia: Audiencia,
  ): Promise<readonly { readonly trabajadorId: string; readonly programaId: string }[]>;
  /**
   * Inscribe en esa versión publicada de la audiencia `induccion` a las personas vigentes de la empresa (no retiradas ni de
   * prueba) que aún no tienen inscripción en su ciclo. Devuelve cuántas inscripciones nuevas hizo (0033: fija su plazo).
   */
  asignarMasivo(empresaId: string, programaId: string): Promise<number>;
  /** Registros de todos los trabajadores en las actividades con esas claves, en cualquier versión. */
  listProgresoDeClaves(claves: readonly string[]): Promise<readonly (RegistroActividad & { readonly clave: string })[]>;
  listProgreso(trabajadorId: string, actividadIds: readonly string[]): Promise<readonly RegistroActividad[]>;
  /** Inserta o actualiza (`unique (trabajador_id, actividad_id)`). */
  guardarProgreso(registros: readonly RegistroActividad[]): Promise<void>;
}
