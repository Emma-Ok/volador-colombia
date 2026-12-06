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
  /** Preguntas que se eligen al azar en cada intento. */
  readonly preguntasPorIntento: number;
  /** Respuestas correctas necesarias para aprobar. */
  readonly notaMinima: number;
  /** Intentos (no archivados) antes de tener que volver a ver el video. */
  readonly maxIntentos: number;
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

export interface OpcionPregunta {
  readonly id: string;
  readonly texto: string;
  readonly esCorrecta: boolean;
}

/** Pregunta con sus opciones (incluye `esCorrecta`: NUNCA sale del backend). */
export interface PreguntaConOpciones {
  readonly id: string;
  readonly enunciado: string;
  readonly opciones: readonly OpcionPregunta[];
}

export interface Intento {
  readonly id: string;
  readonly trabajadorId: string;
  readonly cursoId: string;
  /** Preguntas del intento en el orden en que se muestran. */
  readonly preguntasIds: readonly string[];
  readonly iniciadoAt: string;
  /** `null` = intento abierto. */
  readonly finalizadoAt: string | null;
  readonly puntaje: number | null;
  readonly total: number | null;
  readonly aprobado: boolean | null;
  readonly archivado: boolean;
}

export interface RespuestaElegida {
  readonly preguntaId: string;
  readonly opcionId: string;
}

export interface CierreIntento {
  readonly respuestas: readonly RespuestaElegida[];
  readonly puntaje: number;
  readonly total: number;
  readonly aprobado: boolean;
  readonly finalizadoAt: string;
}

/** Datos de la empresa que van en el certificado. */
export interface EmpresaCertificado {
  readonly id: string;
  readonly nombre: string;
  readonly nit: string | null;
  readonly responsableSst: string | null;
  readonly representanteLegal: string | null;
  readonly logoUrl: string | null;
  readonly firmaSstUrl: string | null;
  readonly firmaRepresentanteUrl: string | null;
}

export interface TrabajadorCertificado {
  readonly id: string;
  readonly empresaId: string;
  readonly nombre: string;
  readonly cedula: string;
  readonly cargo: string | null;
  readonly tipo: string | null;
}

/**
 * Snapshot inmutable guardado en `certificados.datos` al emitir: lo que se certificó, aunque después cambien la
 * empresa, el trabajador o el curso. Claves en snake_case, tal como quedan en el jsonb.
 */
export interface DatosCertificado {
  readonly empresa: string;
  readonly nit: string | null;
  readonly nombre: string;
  readonly cedula: string;
  readonly cargo: string | null;
  readonly tipo: string | null;
  readonly curso: string;
  readonly puntaje: number;
  readonly total: number;
  /** Fecha de emisión en America/Bogota, `aaaa-mm-dd`. */
  readonly fecha: string;
  readonly responsable_sst: string | null;
  readonly representante_legal: string | null;
  /** Cambia el texto del certificado ("y participó en la identificación de peligros…"). */
  readonly requiere_peligros: boolean;
}

export interface Certificado {
  readonly id: string;
  readonly codigo: string;
  readonly trabajadorId: string;
  readonly cursoId: string;
  readonly intentoId: string;
  readonly emitidoAt: string;
  readonly pdfPath: string | null;
  readonly datos: DatosCertificado;
  readonly revocado: boolean;
}

export interface NuevoCertificado {
  readonly codigo: string;
  readonly trabajadorId: string;
  readonly cursoId: string;
  readonly intentoId: string;
  readonly emitidoAt: string;
  readonly datos: DatosCertificado;
}

/** Resultado de insertar un certificado (las restricciones únicas resuelven la idempotencia y las colisiones). */
export type CreacionCertificado =
  | { readonly kind: 'creado'; readonly certificado: Certificado }
  /** Ya había uno para el trabajador y el curso (emisión concurrente). */
  | { readonly kind: 'ya_existe' }
  /** El código aleatorio ya estaba en uso: generar otro. */
  | { readonly kind: 'codigo_repetido' };

export interface EmpresasRepository {
  findByCodigoAcceso(codigo: string): Promise<Empresa | null>;
  findParaCertificado(empresaId: string): Promise<EmpresaCertificado | null>;
}

export interface TrabajadoresRepository {
  findByEmpresaYCedula(empresaId: string, cedula: string): Promise<Trabajador | null>;
  findParaCertificado(trabajadorId: string): Promise<TrabajadorCertificado | null>;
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
  /** Deja el video en cero (agotó los intentos sin aprobar). `updatedAt` es el nuevo ancla del heartbeat. */
  reiniciar(trabajadorId: string, cursoId: string, updatedAt: string): Promise<void>;
}

export interface EvaluacionRepository {
  /** Preguntas activas del curso con sus opciones. */
  listPreguntasActivas(cursoId: string): Promise<readonly PreguntaConOpciones[]>;
  /** Preguntas por id (aunque se hayan desactivado después de abrir el intento), en cualquier orden. */
  findPreguntas(ids: readonly string[]): Promise<readonly PreguntaConOpciones[]>;
  /** Intentos no archivados del trabajador en el curso, del más antiguo al más reciente. */
  listIntentosVigentes(trabajadorId: string, cursoId: string): Promise<readonly Intento[]>;
  findIntento(id: string): Promise<Intento | null>;
  /** Abre un intento. `null` si ya había uno abierto (índice único `intentos_uno_abierto_idx`). */
  crearIntento(input: { trabajadorId: string; cursoId: string; preguntasIds: readonly string[] }): Promise<Intento | null>;
  /**
   * Guarda las respuestas y cierra el intento. `false` si ya estaba cerrado o se calificó a la vez en otra
   * petición (la restricción única de `respuestas` y la condición `finalizado_at is null` lo impiden).
   */
  cerrarIntento(intentoId: string, cierre: CierreIntento): Promise<boolean>;
  /** Archiva los intentos vigentes (al agotarlos): dejan de contar para el límite. */
  archivarIntentos(trabajadorId: string, cursoId: string): Promise<void>;
}

export interface CertificadosRepository {
  findByTrabajadorCurso(trabajadorId: string, cursoId: string): Promise<Certificado | null>;
  findByCodigo(codigo: string): Promise<Certificado | null>;
  crear(certificado: NuevoCertificado): Promise<CreacionCertificado>;
  setPdfPath(id: string, pdfPath: string): Promise<void>;
}

/** Bucket privado `certificados` de Storage. */
export interface ArchivosRepository {
  subirPdf(path: string, contenido: Uint8Array): Promise<void>;
  /** `null` si el archivo no existe. */
  descargarPdf(path: string): Promise<Uint8Array | null>;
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
}
