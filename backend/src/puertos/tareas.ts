/** Persona vigente a la que le toca un aviso (retiradas y de prueba nunca llegan aquí). */
export interface PersonaAvisable {
  readonly trabajadorId: string;
  readonly nombre: string;
  readonly sede: string | null;
  /** 'Trabajador' | 'Contratista'. */
  readonly tipo: string | null;
}

export interface RecordatorioPendiente extends PersonaAvisable {
  readonly programa: string;
  /** Días sin avanzar. */
  readonly dias: number;
  /** `induccion` si el recordatorio es de la inducción de trabajadores y contratistas (0041). */
  readonly audiencia?: 'induccion';
}

export interface VencimientoPendiente extends PersonaAvisable {
  readonly certificadoId: string;
  readonly programa: string;
  /** Último día de vigencia, `aaaa-mm-dd`. */
  readonly venceEl: string;
  readonly vencido: boolean;
}

/** Persona con el plazo de su capacitación por vencer o vencido, sin el aviso de esa inscripción (0033). */
export interface PlazoPendiente extends PersonaAvisable {
  readonly audiencia: string;
  readonly ciclo: number;
  readonly programa: string;
  /** Último día, `aaaa-mm-dd`. */
  readonly fechaLimite: string;
  readonly diasRestantes: number;
  readonly vencido: boolean;
}

/**
 * Lecturas y escrituras de la tarea diaria (funciones SQL `tareas_*` y `reinducciones_abrir`, 0032). Las lecturas ya
 * excluyen a quien recibió el aviso: repetir la tarea el mismo día no encuentra a nadie.
 */
export interface TareasRepository {
  listEmpresas(): Promise<string[]>;
  /** Vencimiento de los certificados emitidos sin fecha (aparte: el certificado no se toca). Idempotente. */
  fijarVencimientos(): Promise<void>;
  vencimientos(empresaId: string, hoy: string, diasAviso: number): Promise<VencimientoPendiente[]>;
  recordatorios(empresaId: string, hoy: string, dias: number, cadaDias: number): Promise<RecordatorioPendiente[]>;
  /** Plazo de la capacitación por vencer o vencido (función SQL `tareas_plazos`, 0033). */
  plazos(empresaId: string, hoy: string): Promise<PlazoPendiente[]>;
  /** Abre el ciclo siguiente de los trabajadores con el certificado vencido. Devuelve cuántos. */
  abrirReinducciones(empresaId: string, hoy: string): Promise<number>;
}
