import type {
  Audiencia,
  CategoriaPeligro,
  DatosFormato,
  EsquemaFormato,
  EstadoActividadValor,
  EstadoRequisito,
  EstadoTrabajador,
  GrupoPregunta,
  ModalidadVinculacion,
  NivelPeligro,
  Programa,
  RequisitoContratista,
  RolAdmin,
  TipoArchivoDocumento,
  TipoPregunta,
  TipoTrabajador,
} from '@volador/shared';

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
  /** Puntos necesarios para aprobar (con 1 punto por pregunta, respuestas correctas). */
  readonly notaMinima: number;
  /** Intentos (no archivados) antes de tener que volver a ver el video. */
  readonly maxIntentos: number;
  /** Paso 3 (identificación de peligros, Fase 3). */
  readonly requierePeligros: boolean;
  /** Las preguntas salen en su `orden` (no al azar). */
  readonly ordenFijo: boolean;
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
  /** `grupos`: id del grupo al que pertenece (NUNCA sale del backend: delataría la respuesta). */
  readonly grupo?: string | null;
  /** Queda al final aunque se barajen las demás ("Todas las anteriores", "No aplica"). */
  readonly fija?: boolean;
}

/** Pregunta con sus opciones (incluye `esCorrecta`: NUNCA sale del backend). Opciones en su `orden`. */
export interface PreguntaConOpciones {
  readonly id: string;
  readonly enunciado: string;
  readonly opciones: readonly OpcionPregunta[];
  /** Por defecto `unica` (preguntas anteriores a 0009). */
  readonly tipo?: TipoPregunta;
  readonly ayuda?: string | null;
  readonly seleccionar?: number | null;
  readonly grupos?: readonly GrupoPregunta[] | null;
  /** Por defecto `true`; `false` = se guarda pero la revisa el responsable SST. */
  readonly califica?: boolean;
  /** Puntos que vale la pregunta (0013; por defecto 1 = cuenta respuestas correctas). */
  readonly puntos?: number;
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

/** Respuesta validada contra su pregunta (forma normalizada para guardar y calificar). */
export interface RespuestaElegida {
  readonly preguntaId: string;
  /** Opciones marcadas (en `grupos`, todas las de los grupos). Vacío en `abierta`. */
  readonly opcionIds: readonly string[];
  /** `grupos`: opciones por grupo. */
  readonly grupos: Readonly<Record<string, readonly string[]>> | null;
  /** `abierta`: el texto. */
  readonly texto: string | null;
}

export interface RespuestaCalificada extends RespuestaElegida {
  /** `null` = no se califica sola (revisión del responsable SST). */
  readonly correcta: boolean | null;
}

/** Respuesta a una pregunta sin calificación automática, para la revisión del responsable SST. */
export interface RespuestaParaRevision {
  readonly preguntaId: string;
  readonly enunciado: string;
  readonly orden: number | null;
  readonly texto: string | null;
  /** Textos de las opciones marcadas. */
  readonly opciones: readonly string[];
  readonly respondidaAt: string;
}

export interface CierreIntento {
  readonly respuestas: readonly RespuestaCalificada[];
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
  /** `aaaa-mm-dd` o `null`. Nunca entra al snapshot del certificado ni a las exportaciones. */
  readonly fechaExpedicion: string | null;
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
  /** Certificado de ingreso de contratistas (0014): cambia el título y el texto del PDF. */
  readonly clase?: 'ingreso_contratista' | undefined;
  readonly empresa_contratista?: string | null | undefined;
  readonly nit_contratista?: string | null | undefined;
  /** Último día de vigencia (`aaaa-mm-dd`). */
  readonly vence_el?: string | null | undefined;
}

export interface Certificado {
  readonly id: string;
  readonly codigo: string;
  readonly trabajadorId: string;
  readonly cursoId: string;
  /** Programa completado (`null` en los certificados por curso anteriores a la unificación). */
  readonly programaId: string | null;
  readonly intentoId: string;
  readonly emitidoAt: string;
  /** Último día de vigencia (certificado de ingreso de contratistas); `null` = sin vencimiento. */
  readonly venceEl: string | null;
  readonly pdfPath: string | null;
  readonly datos: DatosCertificado;
  readonly revocado: boolean;
  readonly revocadoAt: string | null;
  readonly revocadoMotivo: string | null;
}

export interface NuevoCertificado {
  readonly codigo: string;
  readonly trabajadorId: string;
  readonly cursoId: string;
  readonly programaId: string;
  readonly intentoId: string;
  readonly emitidoAt: string;
  readonly venceEl?: string | null;
  readonly datos: DatosCertificado;
}

/** Resultado de insertar un certificado (las restricciones únicas resuelven la idempotencia y las colisiones). */
export type CreacionCertificado =
  | { readonly kind: 'creado'; readonly certificado: Certificado }
  /** Ya había uno para el trabajador y el programa (emisión concurrente). */
  | { readonly kind: 'ya_existe' }
  /** El código aleatorio ya estaba en uso: generar otro. */
  | { readonly kind: 'codigo_repetido' };

// ── Fase 3: identificación de peligros ──────────────────────────────────────────────────────────────────────

export interface PeligroCatalogo {
  readonly id: string;
  readonly categoria: CategoriaPeligro;
  readonly nombre: string;
  readonly orden: number | null;
}

export interface ItemIdentificacion {
  readonly peligroId: string;
  readonly descripcion: string | null;
  readonly nivelPercibido: NivelPeligro;
  readonly controlSugerido: string | null;
}

export interface NuevaIdentificacion {
  readonly trabajadorId: string;
  readonly cursoId: string;
  readonly area: string;
  readonly actividad: string;
  readonly observaciones: string | null;
  readonly items: readonly ItemIdentificacion[];
}

export interface ItemIdentificacionGuardado extends ItemIdentificacion {
  readonly categoria: CategoriaPeligro;
  readonly peligro: string;
}

export interface IdentificacionGuardada {
  readonly id: string;
  readonly trabajadorId: string;
  readonly cursoId: string;
  readonly area: string;
  readonly actividad: string;
  readonly observaciones: string | null;
  readonly createdAt: string;
  readonly items: readonly ItemIdentificacionGuardado[];
}

/** Identificación con los datos del trabajador (consolidado y exportación del admin). */
export interface IdentificacionConTrabajador extends IdentificacionGuardada {
  readonly trabajador: { readonly nombre: string; readonly cedula: string; readonly cargo: string | null };
}

// ── Fase 3: panel admin ─────────────────────────────────────────────────────────────────────────────────────

export interface AdminCuenta {
  readonly id: string;
  readonly empresaId: string;
  readonly email: string;
  readonly nombre: string | null;
}

/** Admin autenticado por su cookie (`c.var.admin`). Todo lo del panel se filtra por `empresaId`. */
export interface AdminSesionActiva {
  readonly adminId: string;
  readonly email: string;
  readonly nombre: string | null;
  readonly empresaId: string;
  readonly empresaNombre: string;
  readonly codigoEmpresa: string;
  /** `sst` ve los datos sensibles de los formatos; `consulta`, solo el cumplimiento. */
  readonly rol: RolAdmin;
}

export type TipoEventoOtp = 'solicitud' | 'fallo';

export interface EntradaAuditoria {
  readonly adminId: string;
  readonly empresaId: string;
  readonly accion: string;
  readonly entidad: string;
  readonly entidadId: string | null;
  readonly detalle: Readonly<Record<string, string | number | boolean | null>>;
}

/** Fila de cumplimiento por trabajador (funciones SQL `admin_estado_trabajadores` / `admin_listar_trabajadores`). */
export interface FilaCumplimiento {
  readonly trabajadorId: string;
  readonly cedula: string;
  readonly nombre: string;
  readonly cargo: string | null;
  readonly tipo: TipoTrabajador | null;
  readonly actividadesCompletadas: number;
  readonly actividadesTotal: number;
  readonly porcentajeVideo: number;
  readonly videoCompletado: boolean;
  readonly intentosUsados: number;
  readonly mejorPuntaje: number | null;
  readonly totalPreguntas: number | null;
  readonly peligros: boolean;
  readonly certificadoCodigo: string | null;
  readonly certificadoFecha: string | null;
  readonly certificadoRevocado: boolean;
  readonly estado: EstadoTrabajador;
}

export interface ConteosCumplimiento {
  readonly trabajadores: number;
  readonly completados: number;
  readonly enProgreso: number;
  readonly sinIniciar: number;
  readonly certificadosEmitidos: number;
  readonly certificadosRevocados: number;
}

export interface ConsultaTrabajadores {
  readonly empresaId: string;
  readonly programaId: string | null;
  readonly buscar?: string | undefined;
  readonly estado?: EstadoTrabajador | undefined;
  readonly tipo?: TipoTrabajador | undefined;
  /** Solo los que tienen algún formato digital del programa sin enviar. */
  readonly formatosPendientes?: boolean | undefined;
  /** `undefined` = todas (exportación). */
  readonly limite?: number | undefined;
  readonly offset?: number | undefined;
}

export interface DatosTrabajador {
  readonly cedula: string;
  readonly nombre: string;
  readonly cargo: string | null;
  readonly tipo: TipoTrabajador;
  /** `aaaa-mm-dd`. Obligatoria al crear desde el formulario; en la importación, opcional. */
  readonly fechaExpedicion: string | null;
}

/** Fila de una importación CSV: sin `fechaExpedicion` (columna vacía o ausente) no se toca la que ya estaba. */
export type FilaImportacion = Omit<DatosTrabajador, 'fechaExpedicion'> & {
  readonly fechaExpedicion?: string | undefined;
  /** Empresa contratista (0012, solo contratistas): ya resuelta a su id; vacía no cambia la registrada. */
  readonly empresaContratistaId?: string | undefined;
  /** Perfil laboral (0011), opcional: una columna vacía no cambia el dato registrado. */
  readonly perfil?: Partial<Omit<PerfilLaboral, 'modalidad'>> | undefined;
};

/** Empresa contratista (0012). */
export interface EmpresaContratista {
  readonly id: string;
  readonly nombre: string;
  readonly nit: string;
}

export interface EmpresasContratistasRepository {
  /** Crea las que no existen (por NIT) y devuelve el id de cada NIT. El nombre de una existente no cambia. */
  asegurar(empresaId: string, empresas: readonly Omit<EmpresaContratista, 'id'>[]): Promise<ReadonlyMap<string, string>>;
  listar(empresaId: string): Promise<readonly EmpresaContratista[]>;
  /** Empresa contratista de la persona (`null` si no tiene). */
  findDeTrabajador(trabajadorId: string): Promise<EmpresaContratista | null>;
}

// ── Requisitos documentales del contratista (0013) ──────────────────────────────────────────────────────────

export interface RequisitoRegistro {
  readonly trabajadorId: string;
  readonly requisito: RequisitoContratista;
  readonly estado: EstadoRequisito;
  /** `aaaa-mm-dd`: solo seguridad social. */
  readonly fechaVigencia: string | null;
  readonly noPoseeMotivo: string | null;
  /** ISO 8601: cuándo declaró "No poseo este documento". */
  readonly novedadAt: string | null;
  readonly novedadAceptadaAt: string | null;
  readonly rechazoMotivo: string | null;
  readonly revisadoAt: string | null;
  readonly enviadoAt: string | null;
  readonly updatedAt: string;
}

/** Columnas que cambian en un requisito (las omitidas no se tocan). */
export interface CambioRequisito {
  readonly estado?: EstadoRequisito;
  readonly fechaVigencia?: string | null;
  readonly noPoseeMotivo?: string | null;
  readonly novedadAt?: string | null;
  readonly novedadAceptadaAt?: string | null;
  readonly novedadAceptadaPor?: string | null;
  readonly rechazoMotivo?: string | null;
  readonly revisadoAt?: string | null;
  readonly revisadoPor?: string | null;
  readonly enviadoAt?: string | null;
}

export interface ArchivoContratista {
  readonly id: string;
  readonly trabajadorId: string;
  readonly requisito: RequisitoContratista;
  readonly dosis: number | null;
  /** `aaaa-mm-dd`: fecha de aplicación de la dosis. */
  readonly fechaDosis: string | null;
  readonly path: string;
  readonly mime: TipoArchivoDocumento;
  readonly bytes: number;
  readonly sha256: string;
  readonly nombreOriginal: string;
  readonly createdAt: string;
}

export interface ContratistasRepository {
  listRequisitos(trabajadorId: string): Promise<readonly RequisitoRegistro[]>;
  /** Del más reciente al más antiguo. */
  listArchivos(trabajadorId: string): Promise<readonly ArchivoContratista[]>;
  findArchivo(id: string): Promise<ArchivoContratista | null>;
  /** Crea el requisito si no existía y aplica los cambios (`updated_at` = `ahora`). */
  guardarRequisito(trabajadorId: string, requisito: RequisitoContratista, cambios: CambioRequisito, ahora: string): Promise<RequisitoRegistro>;
  crearArchivo(archivo: Omit<ArchivoContratista, 'id' | 'createdAt'>): Promise<ArchivoContratista>;
  /** Bucket privado `contratistas` (sin sobrescribir: cada subida usa un path nuevo). */
  subirArchivo(path: string, contenido: Uint8Array, mime: TipoArchivoDocumento): Promise<void>;
  descargarArchivo(path: string): Promise<Uint8Array | null>;
  // ── Panel admin (0014) ──
  /** Contratistas de la empresa (tipo `Contratista`) con su empresa contratista, por nombre. */
  listContratistasEmpresa(empresaId: string): Promise<readonly ContratistaBase[]>;
  /** Requisitos de todos los contratistas de la empresa. */
  listRequisitosEmpresa(empresaId: string): Promise<readonly RequisitoRegistro[]>;
  /** Certificados emitidos de un programa. */
  listCertificadosPrograma(programaId: string): Promise<readonly Certificado[]>;
  /** Respuestas enviadas a esos formatos (de la empresa: los formatos son por empresa). */
  listFormatosEnviados(formatoIds: readonly string[]): Promise<readonly { readonly trabajadorId: string; readonly formatoId: string }[]>;
}

export interface ContratistaBase {
  readonly id: string;
  readonly cedula: string;
  readonly nombre: string;
  readonly cargo: string | null;
  readonly empresaContratista: { readonly id: string; readonly nombre: string; readonly nit: string } | null;
}

export interface EmpresasRepository {
  findByCodigoAcceso(codigo: string): Promise<Empresa | null>;
  findParaCertificado(empresaId: string): Promise<EmpresaCertificado | null>;
}

export interface TrabajadoresRepository {
  findByEmpresaYCedula(empresaId: string, cedula: string): Promise<Trabajador | null>;
  findParaCertificado(trabajadorId: string): Promise<TrabajadorCertificado | null>;
  /** Trabajador de la empresa (`null` si no existe o es de otra empresa: aislamiento del panel admin). */
  findDeEmpresa(id: string, empresaId: string): Promise<TrabajadorCertificado | null>;
  /** `cedula_duplicada` si ya existe esa cédula en la empresa (`unique (empresa_id, cedula)`). */
  crear(empresaId: string, datos: DatosTrabajador): Promise<TrabajadorCertificado | 'cedula_duplicada'>;
  actualizar(
    id: string,
    empresaId: string,
    cambios: Partial<DatosTrabajador>,
  ): Promise<TrabajadorCertificado | 'cedula_duplicada' | null>;
  /** Cédulas existentes de la empresa (para clasificar una importación en creados/actualizados). */
  listCedulas(empresaId: string): Promise<ReadonlySet<string>>;
  /** Inserta o actualiza por cédula (importación CSV). Una fila sin fecha no borra la fecha guardada. */
  upsertMuchos(empresaId: string, filas: readonly FilaImportacion[]): Promise<void>;
  /** De esos ids (de la empresa), los que no tienen fecha de expedición (marca de la lista del panel). */
  idsSinFechaExpedicion(empresaId: string, ids: readonly string[]): Promise<ReadonlySet<string>>;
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

export interface EvaluacionRepository {
  /** Preguntas activas del curso con sus opciones. */
  listPreguntasActivas(cursoId: string): Promise<readonly PreguntaConOpciones[]>;
  /** Preguntas por id (aunque se hayan desactivado después de abrir el intento), en cualquier orden. */
  findPreguntas(ids: readonly string[]): Promise<readonly PreguntaConOpciones[]>;
  /** Todos los intentos (también los archivados), del más antiguo al más reciente (detalle del admin). */
  listIntentos(trabajadorId: string, cursoId: string): Promise<readonly Intento[]>;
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
  /**
   * Respuestas sin calificación automática (abiertas y las de `califica = false`) del último intento cerrado del
   * trabajador en el curso, para la revisión del responsable SST.
   */
  listRespuestasParaRevision(trabajadorId: string, cursoId: string): Promise<RespuestaParaRevision[]>;
}

export interface CertificadosRepository {
  /** Certificado del programa (uno por trabajador y programa). */
  findByTrabajadorPrograma(trabajadorId: string, programaId: string): Promise<Certificado | null>;
  findByCodigo(codigo: string): Promise<Certificado | null>;
  crear(certificado: NuevoCertificado): Promise<CreacionCertificado>;
  setPdfPath(id: string, pdfPath: string): Promise<void>;
  /** Revoca si no estaba revocado. `false` si ya lo estaba (o lo revocó otra petición a la vez). */
  revocar(id: string, revocadoAt: string, motivo: string): Promise<boolean>;
}

/** Bucket privado `certificados` de Storage. */
export interface ArchivosRepository {
  subirPdf(path: string, contenido: Uint8Array): Promise<void>;
  /** `null` si el archivo no existe. */
  descargarPdf(path: string): Promise<Uint8Array | null>;
}

export interface PeligrosRepository {
  /** Catálogo activo, ordenado por categoría y `orden`. */
  listCatalogoActivo(): Promise<readonly PeligroCatalogo[]>;
  findIdentificacion(trabajadorId: string, cursoId: string): Promise<IdentificacionGuardada | null>;
  /** Guarda la identificación con sus ítems. `null` si ya existía una (`unique (trabajador_id, curso_id)`). */
  crearIdentificacion(nueva: NuevaIdentificacion): Promise<IdentificacionGuardada | null>;
  /** Identificaciones del curso de los trabajadores de la empresa, de la más reciente a la más antigua. */
  listIdentificaciones(empresaId: string, cursoId: string): Promise<readonly IdentificacionConTrabajador[]>;
}

export interface AdminsRepository {
  /** Admin activo con ese correo (en minúsculas), o `null`. */
  findActivoPorEmail(email: string): Promise<AdminCuenta | null>;
}

export interface AdminSesionesRepository {
  create(input: { adminId: string; tokenHash: string; expiresAt: string }): Promise<void>;
  /** Sesión vigente de un admin activo, con su empresa. */
  findActivaPorHash(tokenHash: string, ahora: string): Promise<AdminSesionActiva | null>;
  deleteByHash(tokenHash: string): Promise<void>;
  deleteVencidas(adminId: string, ahora: string): Promise<void>;
}

/** Eventos del login por código (límite de solicitudes y de códigos fallidos por correo). */
export interface OtpEventosRepository {
  registrar(email: string, tipo: TipoEventoOtp, momento: string): Promise<void>;
  contarDesde(email: string, tipo: TipoEventoOtp, desde: string): Promise<number>;
}

/** Código de un solo uso y enlace al correo (Supabase Auth, flujo PKCE). */
export interface CodigoCorreoRepository {
  /**
   * Envía el correo (enlace a `redirectTo` y, si la plantilla lo trae, el código). Devuelve el verificador PKCE de
   * esta solicitud, o `null` si el envío falló (se registra en el log y no se propaga: la respuesta no revela nada).
   */
  enviar(email: string, redirectTo: string): Promise<{ readonly codeVerifier: string } | null>;
  /** `true` si el código es válido para ese correo. */
  verificar(email: string, codigo: string): Promise<boolean>;
  /** Canjea el `code` del enlace con su verificador. Devuelve el correo de la cuenta, o `null` si no sirve. */
  canjearEnlace(code: string, codeVerifier: string): Promise<string | null>;
}

/** Solicitud pendiente de un enlace al correo (`admin_enlaces`). */
export interface EnlaceAdmin {
  readonly email: string;
  readonly codeVerifier: string;
}

export interface EnlacesAdminRepository {
  /** Guarda la solicitud y purga las vencidas. */
  crear(input: { id: string; email: string; codeVerifier: string; expiresAt: string }, ahora: string): Promise<void>;
  /** La BORRA y la devuelve si existe y no ha vencido (un solo uso, también con peticiones simultáneas). */
  consumir(id: string, ahora: string): Promise<EnlaceAdmin | null>;
}

export interface AuditoriaRepository {
  registrar(entrada: EntradaAuditoria): Promise<void>;
}

// ── Formatos digitales (0010) ────────────────────────────────────────────────────────────────────────────────

/** Formato de la empresa con su esquema (validado al leerlo). */
export interface FormatoDefinicion {
  readonly id: string;
  readonly empresaId: string;
  readonly codigo: string;
  readonly titulo: string;
  readonly proceso: string;
  readonly version: string;
  readonly fechaVersion: string;
  readonly esquema: EsquemaFormato;
}

/** Respuesta enviada (inmutable: un trigger impide editarla o borrarla). */
export interface RespuestaFormato {
  readonly id: string;
  readonly trabajadorId: string;
  readonly formatoId: string;
  readonly datos: DatosFormato;
  /** `null` en los formatos sin firma (la encuesta sociodemográfica). */
  readonly firmaPath: string | null;
  readonly pdfPath: string;
  readonly enviadoAt: string;
  /** SHA-256 (hex) del PDF guardado. */
  readonly hashSha256: string;
}

export interface NuevaRespuestaFormato {
  readonly trabajadorId: string;
  readonly formatoId: string;
  readonly datos: DatosFormato;
  readonly firmaPath: string | null;
  readonly pdfPath: string;
  readonly enviadoAt: string;
  /** HMAC-SHA256 (hex) de la IP: trazabilidad sin guardar la IP. */
  readonly ipHash: string;
  readonly userAgent: string | null;
  readonly hashSha256: string;
}

export type TipoArchivoFormato = 'application/pdf' | 'image/png';

/**
 * Perfil laboral (0010–0011): prellena y bloquea los formatos. Lo que falta lo diligencia el trabajador y queda
 * guardado la primera vez (nunca se sobrescribe desde un formato).
 */
export interface PerfilLaboral {
  readonly modalidad: ModalidadVinculacion | null;
  readonly tipoDocumento: string | null;
  readonly area: string | null;
  readonly sede: string | null;
  /** `aaaa-mm-dd`. */
  readonly fechaIngreso: string | null;
  readonly relacionLaboral: string | null;
  readonly formaVinculacion: string | null;
}

export const PERFIL_LABORAL_VACIO: PerfilLaboral = {
  modalidad: null,
  tipoDocumento: null,
  area: null,
  sede: null,
  fechaIngreso: null,
  relacionLaboral: null,
  formaVinculacion: null,
};

export interface TrabajadorConPerfil {
  readonly id: string;
  readonly cedula: string;
  readonly nombre: string;
  readonly cargo: string | null;
  readonly perfil: PerfilLaboral;
}

export interface FormatosRepository {
  /** Formato de la empresa (`null` si no existe, es de otra empresa o su esquema no es válido). */
  findFormato(id: string, empresaId: string): Promise<FormatoDefinicion | null>;
  findRespuesta(trabajadorId: string, formatoId: string): Promise<RespuestaFormato | null>;
  /** Formatos enviados por el trabajador (para el estado del programa). */
  listEnviados(trabajadorId: string): Promise<readonly { readonly formatoId: string; readonly enviadoAt: string }[]>;
  /** `duplicada` si ya había una (`unique (trabajador_id, formato_id)`). */
  crearRespuesta(nueva: NuevaRespuestaFormato): Promise<RespuestaFormato | 'duplicada'>;
  /** Perfil laboral del trabajador (lo que aún no tiene, `null`). */
  findPerfilLaboral(trabajadorId: string): Promise<PerfilLaboral>;
  /** Guarda solo los datos que el perfil aún no tenía (la primera vez que el trabajador los diligencia). */
  completarPerfilLaboral(trabajadorId: string, datos: Partial<PerfilLaboral>): Promise<void>;
  /** Respuestas del trabajador a los formatos de su empresa, por código (prellenado cruzado). */
  respuestasPorCodigo(trabajadorId: string, empresaId: string): Promise<ReadonlyMap<string, DatosFormato>>;
  /** Formato activo de la empresa por código (`null` si no existe o su esquema no es válido). */
  findFormatoPorCodigo(empresaId: string, codigo: string): Promise<FormatoDefinicion | null>;
  /** Respuestas de un formato (la matriz sociodemográfica). */
  listRespuestasDeFormato(formatoId: string): Promise<readonly { readonly trabajadorId: string; readonly datos: DatosFormato }[]>;
  /** Trabajadores (no contratistas) de la empresa con su perfil laboral, por nombre (una fila de la matriz cada uno). */
  listTrabajadoresConPerfil(empresaId: string): Promise<readonly TrabajadorConPerfil[]>;
  /** Bucket privado `formatos` (sin sobrescribir: cada envío usa un path nuevo). */
  subirArchivo(path: string, contenido: Uint8Array, tipo: TipoArchivoFormato): Promise<void>;
  descargarArchivo(path: string): Promise<Uint8Array | null>;
}

// ── Programa unificado (`/sst`) ──────────────────────────────────────────────────────────────────────────────

/** Programa activo de la empresa con sus secciones y actividades (orden de la base). */
export interface ProgramaEmpresa extends Programa {
  readonly empresaId: string;
  readonly audiencia: Audiencia;
}

/** Fila de `progreso_actividad`. */
export interface RegistroActividad {
  readonly trabajadorId: string;
  readonly actividadId: string;
  readonly estado: EstadoActividadValor;
  readonly completadaAt: string | null;
}

export interface ProgramasRepository {
  /** Programa activo de la empresa para esa audiencia (uno por empresa y audiencia). */
  findActivoDeEmpresa(empresaId: string, audiencia: Audiencia): Promise<ProgramaEmpresa | null>;
  listProgreso(trabajadorId: string, actividadIds: readonly string[]): Promise<readonly RegistroActividad[]>;
  /** Inserta o actualiza (`unique (trabajador_id, actividad_id)`). */
  guardarProgreso(registros: readonly RegistroActividad[]): Promise<void>;
  /** Registros de todos los trabajadores en esas actividades (exportación del panel). */
  listProgresoDeActividades(actividadIds: readonly string[]): Promise<readonly RegistroActividad[]>;
}

/** Consultas agregadas del panel (funciones SQL; SOLO la service role puede ejecutarlas). */
export interface ConsultasAdminRepository {
  resumen(empresaId: string, programaId: string | null): Promise<ConteosCumplimiento>;
  listar(consulta: ConsultaTrabajadores): Promise<{ readonly filas: readonly FilaCumplimiento[]; readonly total: number }>;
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
  readonly peligros: PeligrosRepository;
  readonly admins: AdminsRepository;
  readonly adminSesiones: AdminSesionesRepository;
  readonly otpEventos: OtpEventosRepository;
  readonly loginEventos: LoginEventosRepository;
  readonly codigoCorreo: CodigoCorreoRepository;
  readonly enlacesAdmin: EnlacesAdminRepository;
  readonly auditoria: AuditoriaRepository;
  readonly consultasAdmin: ConsultasAdminRepository;
  readonly programas: ProgramasRepository;
  readonly formatos: FormatosRepository;
  readonly empresasContratistas: EmpresasContratistasRepository;
  readonly contratistas: ContratistasRepository;
}
