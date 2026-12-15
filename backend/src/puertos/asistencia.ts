import type { CampoFormulario, DatosPrecargados, EmpresaOrigen, RespuestaAsistencia } from '@volador/shared';

// ── Registro de asistencia por módulo (0034) ─────────────────────────────────────────────────────────────────

/** Pre-registro de la persona, tal como está en la base. */
export interface FichaPersona {
  readonly trabajadorId: string;
  readonly empresaId: string;
  readonly nombre: string;
  readonly documento: string;
  /** La empresa contratista (0012) si la tiene; si no, la de origen (catálogo u "Otro"). */
  readonly empresa: string | null;
  readonly empresaContratista: string | null;
  readonly empresaOrigenId: string | null;
  readonly empresaOrigenOtro: string | null;
  readonly cargo: string | null;
  readonly correo: string | null;
  readonly modalidad: string | null;
  /** Reinducción (0032): 1 = primera vez. */
  readonly ciclo: number;
  /** `empresas.proyecto_nombre`: reemplaza `{proyecto}`. */
  readonly proyecto: string;
}

/** Lo que la persona completa una sola vez (solo lo que le falta) o SST corrige en su ficha. */
export interface CambiosFicha {
  readonly empresaOrigenId?: string;
  readonly empresaOrigenOtro?: string;
  readonly cargo?: string;
  readonly correo?: string;
}

export interface CalificacionGuardada {
  readonly puntaje: number;
  readonly aprobado: boolean;
  readonly notaMinima: number;
  readonly bloqueante: boolean;
}

/** Copia del pre-registro al responder. */
export interface SnapshotPrecargados extends DatosPrecargados {
  readonly modalidad: string | null;
}

export interface AsistenciaNueva {
  readonly empresaId: string;
  readonly trabajadorId: string;
  readonly cursoId: string;
  /** El módulo en la versión del programa de la persona. */
  readonly actividadId: string;
  readonly intento: number;
  readonly datosPrecargados: SnapshotPrecargados;
  readonly respuestas: RespuestaAsistencia;
  readonly calificacion: CalificacionGuardada | null;
  readonly alertas: readonly string[];
  readonly valida: boolean;
  readonly creadoEn: string;
}

export interface AsistenciaGuardada extends Omit<AsistenciaNueva, 'empresaId' | 'trabajadorId'> {
  readonly id: string;
  readonly ciclo: number;
  /** Como lo ve la persona en el recorrido (el título del curso puede ser otro). */
  readonly moduloTitulo: string;
  readonly programaVersion: number;
  /** Campos del formulario que respondió (para las etiquetas). */
  readonly campos: readonly CampoFormulario[];
}

/** Intentos de una persona en un módulo, en su ciclo actual. */
export interface IntentoAsistencia {
  readonly actividadId: string;
  readonly intento: number;
  readonly valida: boolean;
  readonly creadoEn: string;
}

/** Sin métodos para modificar ni borrar respuestas: son inmutables (y la base lo impide con un trigger). */
export interface AsistenciaRepository {
  findFicha(trabajadorId: string): Promise<FichaPersona | null>;
  /** Solo si esos datos siguen vacíos; `false` si ya no lo están. */
  completarFicha(trabajadorId: string, cambios: CambiosFicha): Promise<boolean>;
  /** Corrección de SST: reemplaza lo que haya (elegir empresa del catálogo borra la escrita, y al revés). */
  corregirFicha(trabajadorId: string, empresaId: string, cambios: CambiosFicha): Promise<void>;
  /** Ciclo actual de la persona. */
  listIntentos(trabajadorId: string, actividadIds: readonly string[]): Promise<readonly IntentoAsistencia[]>;
  /** `'duplicada'`: otro envío guardó ese intento o ya hay una respuesta válida. */
  guardar(nueva: AsistenciaNueva): Promise<{ readonly id: string } | 'duplicada'>;
  /** Todos los ciclos y versiones, de la más reciente a la más antigua. */
  listDePersona(trabajadorId: string): Promise<readonly AsistenciaGuardada[]>;
  /** Módulo (todas las versiones) entre esos instantes (`hasta` excluido), sin las personas de prueba; más antigua primero. */
  listDeModulo(empresaId: string, cursoId: string, desde: string, hasta: string): Promise<readonly AsistenciaGuardada[]>;
}

export interface EmpresasOrigenRepository {
  /** En su orden, con las inactivas. */
  listar(empresaId: string): Promise<readonly EmpresaOrigen[]>;
  crear(empresaId: string, nombre: string, orden: number): Promise<EmpresaOrigen | 'duplicada'>;
  actualizar(
    id: string,
    empresaId: string,
    cambios: { readonly nombre?: string; readonly activo?: boolean; readonly orden?: number },
  ): Promise<'ok' | 'duplicada'>;
}
