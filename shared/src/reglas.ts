/** Constantes compartidas sin dependencias (seguras para el bundle del navegador). */
import { queryNotificaciones, type FiltrosNotificacionesQuery } from './notificacionesReglas.ts';
import type { ImagenEmpresa } from './empresaReglas.ts';
import { queryReportes, type FiltrosReportesQuery } from './reportesReglas.ts';

// ── Reglas del seguimiento (las comparten el reproductor y el servidor) ───────────────────────────────────────

export const REGLAS_PROGRESO = {
  /** Cada cuántos segundos de reproducción real el reproductor envía un heartbeat. */
  heartbeatCadaSeg: 10,
  /** Máximo de segundos que un heartbeat puede sumar. */
  deltaMaximoSeg: 15,
  /**
   * Holgura sobre el tiempo real: un heartbeat no puede sumar más que los segundos transcurridos desde el anterior
   * aceptado × (1 + 10 %). Ver a 2× (o inventar latidos) se rechaza; el reproductor reintenta lo pendiente después.
   */
  toleranciaTiempoPct: 0.1,
  /** Holgura (s) sobre lo visto para `maxPosicion` (no se puede marcar como visto lo que está más adelante). */
  toleranciaSeg: 5,
  /** Holgura (s) del reproductor al detectar que el usuario intenta adelantar. */
  toleranciaAdelantarSeg: 2,
  /** Duración de la sesión del trabajador o contratista desde que ingresa; sigue abierta al cerrar la app. */
  sesionHoras: 24,
  /** Logins fallidos por IP dentro de la ventana antes de responder 429 (anti enumeración de cédulas). */
  maxFallosLogin: 10,
  /** Logins fallidos por cédula dentro de la ventana (cualquier IP) antes de responder 429. */
  maxFallosLoginCedula: 5,
  ventanaLoginMinutos: 15,
} as const;

/**
 * Reproductor sin adelantar (lógica pura, la usa `useVideoProgress`): un salto más allá de lo visto (+ la holgura
 * `toleranciaAdelantarSeg`) vuelve al máximo visto; retroceder o saltar dentro de lo visto se permite.
 */
export function posicionTrasSalto(solicitada: number, maxVisto: number): number {
  return solicitada > maxVisto + REGLAS_PROGRESO.toleranciaAdelantarSeg ? maxVisto : solicitada;
}

/** Velocidad permitida: nunca por encima de 1× (más lento sí); un valor inválido vuelve a 1×. */
export function velocidadPermitida(solicitada: number): number {
  return Number.isFinite(solicitada) && solicitada > 0 && solicitada <= 1 ? solicitada : 1;
}

/** Nombre de la cookie httpOnly de la sesión del trabajador. */
export const COOKIE_SESION = 'sst_sesion';

// ── Audiencias (0012): trabajadores y contratistas, cada uno con su programa ────────────────────────────────

/**
 * Audiencia de un programa: `trabajador` y `contratista` son las de la persona (`trabajadores.tipo`; deciden su programa
 * y su API); `induccion` (0040) es la del programa «Inducción de trabajadores y contratistas», que toman las dos
 * y tiene su propio recorrido (`/induccion`) y su propio certificado. La sesión de una persona nunca la lleva.
 */
export const AUDIENCIAS = ['trabajador', 'contratista', 'induccion'] as const;
export type Audiencia = (typeof AUDIENCIAS)[number];
/** Las audiencias de una persona (la sesión): lo que `audienciaDeTipo` devuelve. */
export type AudienciaPersona = Exclude<Audiencia, 'induccion'>;

/** `trabajadores.tipo` → audiencia ('Contratista' → contratista; lo demás, trabajador). */
export function audienciaDeTipo(tipo: string | null | undefined): AudienciaPersona {
  return tipo === 'Contratista' ? 'contratista' : 'trabajador';
}

/** Entrada del recorrido de cada audiencia (destino después del login). */
export const INICIO_AUDIENCIA: Record<Audiencia, string> = { trabajador: '/sst', contratista: '/contratistas', induccion: '/induccion' };

/**
 * Página de la inducción general dentro del recorrido de cada audiencia de persona (`/sst/induccion`,
 * `/contratistas/induccion`). `/induccion` solo redirige.
 */
export const RUTA_INDUCCION: Record<AudienciaPersona, string> = { trabajador: '/sst/induccion', contratista: '/contratistas/induccion' };

/**
 * Rutas del recorrido (programa, video, evaluación, peligros, formatos, certificado) bajo una base: `/api/sst`
 * para los trabajadores y `/api/contratistas` para los contratistas. Cada base solo responde a su audiencia.
 */
export function apiRecorrido<B extends string>(base: B) {
  const e = encodeURIComponent;
  return {
    base,
    curso: (cursoId: string) => `${base}/cursos/${e(cursoId)}`,
    progreso: `${base}/progreso`,
    /** GET: programa con el estado de cada actividad (`ProgramaTrabajador`). */
    programa: `${base}/programa`,
    /** POST `{}`: marca como hecho un formato o un enlace (`ProgramaTrabajador`). */
    completar: (actividadId: string) => `${base}/actividades/${e(actividadId)}/completar`,
    /** POST: abre (o retoma) un intento de la evaluación (`IntentoActivo`). */
    intentos: (cursoId: string) => `${base}/cursos/${e(cursoId)}/intentos`,
    /** POST: califica y cierra el intento (`ResultadoIntento`). */
    respuestas: (intentoId: string) => `${base}/intentos/${e(intentoId)}/respuestas`,
    /** GET: bandeja de avisos de la persona (`BandejaAvisos`). POST `{}` para marcar leídos: devuelven la bandeja. */
    avisos: `${base}/avisos`,
    avisoLeer: (id: string) => `${base}/avisos/${e(id)}/leer`,
    avisosLeerTodos: `${base}/avisos/leer-todos`,
    /** GET: plazo de la capacitación de la persona (`PlazoPersona`; banner del inicio, 0033). */
    plazo: `${base}/plazo`,
    /** GET: PDF del certificado (solo su dueño). `vista=1` lo sirve `inline` para la vista previa. */
    certificadoPdf: (codigo: string, vista = false) => `${base}/certificados/${e(codigo)}/pdf${vista ? '?vista=1' : ''}`,
    /** GET: catálogo de peligros GTC 45 activo (`PeligroCatalogo[]`). */
    peligrosCatalogo: `${base}/peligros/catalogo`,
    /** POST: registra la identificación de peligros (`RegistroPeligrosResultado`). */
    peligros: (cursoId: string) => `${base}/cursos/${e(cursoId)}/peligros`,
    /** GET: formato digital de la actividad (`FormatoTrabajador`). */
    formato: (actividadId: string) => `${base}/formatos/${e(actividadId)}`,
    /** POST `{datos, firma}`: PDF de vista previa (no se guarda). */
    formatoVistaPrevia: (actividadId: string) => `${base}/formatos/${e(actividadId)}/vista-previa`,
    /** POST `{datos, firma}`: envía el formato al responsable SST (`ResultadoEnvioFormato`); después es inmutable. */
    formatoEnviar: (actividadId: string) => `${base}/formatos/${e(actividadId)}/enviar`,
    /** GET: PDF enviado (solo su dueño). `vista=1` lo sirve `inline`. */
    formatoPdf: (actividadId: string, vista = false) => `${base}/formatos/${e(actividadId)}/pdf${vista ? '?vista=1' : ''}`,
  } as const;
}
export type ApiRecorrido = ReturnType<typeof apiRecorrido>;

/** Rutas de la API de capacitación del trabajador (mismo origen: el frontend las reenvía al Worker `volador-api`). */
export const API_SST = {
  ...apiRecorrido('/api/sst'),
  /** Login común a las dos audiencias: la respuesta trae la `audiencia` (a dónde ir después). */
  login: '/api/sst/login',
  logout: '/api/sst/logout',
  me: '/api/sst/me',
  cursos: '/api/sst/cursos',
  /** GET (sin exigir sesión, siempre 200): saludo del header (`Cuenta`). */
  cuenta: '/api/sst/cuenta',
} as const;

/** Rutas del recorrido del contratista (solo responden a la audiencia `contratista`). */
export const API_CONTRATISTAS = {
  ...apiRecorrido('/api/contratistas'),
  /** GET: requisitos documentales y vacunas del contratista (`DocumentosContratista`). */
  documentos: '/api/contratistas/documentos',
  /**
   * POST (cuerpo = el archivo, `Content-Type` del archivo): sube el soporte de un requisito. Las vacunas llevan
   * `dosis` y `fecha` (y la seguridad social, `vigencia`) en la query.
   */
  subirDocumento: (requisito: string, extra: { readonly dosis?: number; readonly fecha?: string; readonly vigencia?: string } = {}) => {
    const pares: string[] = [];
    if (extra.dosis !== undefined) pares.push(`dosis=${extra.dosis}`);
    if (extra.fecha) pares.push(`fecha=${encodeURIComponent(extra.fecha)}`);
    if (extra.vigencia) pares.push(`vigencia=${encodeURIComponent(extra.vigencia)}`);
    const query = pares.length ? `?${pares.join('&')}` : '';
    return `/api/contratistas/documentos/${encodeURIComponent(requisito)}${query}`;
  },
  /** POST `{motivo}`: "No poseo este documento" (crea una novedad para el responsable SST). */
  noPosee: (requisito: string) => `/api/contratistas/documentos/${encodeURIComponent(requisito)}/no-posee`,
  /** GET: el archivo subido (solo su dueño). */
  archivo: (archivoId: string) => `/api/contratistas/archivos/${encodeURIComponent(archivoId)}`,
} as const;

// Estados de los requisitos y documentos con datos propios (0036: ARL y aptitud médica).
export * from './contratistas/reglasDocumentos.ts';
export * from './contratistas/reglasVacunas.ts';

// ── Requisitos documentales del contratista (0013) ──────────────────────────────────────────────────────────

/** Documentos que adjunta el contratista (uno por actividad `documento`). */
export const DOCUMENTOS_CONTRATISTA = [
  'cedula',
  'seguridad_social',
  'arl_afiliacion',
  'aptitud_medica',
  'entrega_epp',
  'induccion_empresa',
] as const;
export type DocumentoContratista = (typeof DOCUMENTOS_CONTRATISTA)[number];

/** Vacunas que se pueden exigir y sus dosis iniciales (un carné y una fecha por dosis). */
export const VACUNAS_CONTRATISTA = { vacuna_tetano: 3, vacuna_fiebre_amarilla: 1 } as const;
export type VacunaId = keyof typeof VACUNAS_CONTRATISTA;
export const VACUNAS = Object.keys(VACUNAS_CONTRATISTA) as readonly VacunaId[];

/** Cada requisito que se revisa por separado (un documento o una vacuna). */
export const REQUISITOS_CONTRATISTA = [
  ...DOCUMENTOS_CONTRATISTA,
  'vacuna_tetano',
  // Ya no se exige (0038): se conserva para leer lo que hay guardado.
  'vacuna_hepatitis_b',
  'vacuna_fiebre_amarilla',
] as const satisfies readonly (DocumentoContratista | VacunaId | 'vacuna_hepatitis_b')[];
export type RequisitoContratista = (typeof REQUISITOS_CONTRATISTA)[number];

/** `config.requisito` de una actividad `documento`: un documento o el esquema de vacunación completo. */
export const ACTIVIDADES_DOCUMENTO = [...DOCUMENTOS_CONTRATISTA, 'vacunas'] as const;
export type ActividadDocumentoRequisito = (typeof ACTIVIDADES_DOCUMENTO)[number];

/**
 * Configuración de una actividad `documento` (0013; editable por versión del programa desde el gestor, 0019):
 * - `vigenciaDias`: el documento vence tantos días después de enviarlo (`null`: no vence; la seguridad social
 *   siempre pide su fecha de vigencia al subirla; la ARL y la aptitud médica cuentan
 *   desde la fecha de expedición o del examen).
 * - `permiteNoPosee`: muestra "No poseo este documento" (novedad para el responsable SST).
 * - `dosis` (solo `vacunas`): vacunas exigidas y número de dosis de cada una (`null`: todas, con el esquema de la empresa).
 */
export interface ConfigDocumento {
  readonly requisito: ActividadDocumentoRequisito;
  readonly vigenciaDias: number | null;
  readonly permiteNoPosee: boolean;
  readonly dosis: Readonly<Partial<Record<VacunaId, number>>> | null;
}

export const REGLAS_REQUISITO = { maxDosis: 5, maxVigenciaDias: 3650 } as const;

/** Lo que pide cada requisito según la versión del programa. */
export interface ReglaRequisito {
  readonly requisito: RequisitoContratista;
  /** Solo vacunas: dosis que fija el programa; `null`, las del esquema de la empresa (0037). */
  readonly dosis: number | null;
  readonly vigenciaDias: number | null;
  readonly permiteNoPosee: boolean;
}

/** Requisitos (con sus reglas) que cubre una actividad `documento`. */
export function reglasDeActividad(config: ConfigDocumento): readonly ReglaRequisito[] {
  const comunes = { vigenciaDias: config.vigenciaDias, permiteNoPosee: config.permiteNoPosee };
  if (config.requisito !== 'vacunas') return [{ requisito: config.requisito, dosis: null, ...comunes }];
  const exigidas = config.dosis;
  return VACUNAS.flatMap((v) => {
    const dosis = exigidas === null ? null : exigidas[v];
    return dosis === undefined ? [] : [{ requisito: v, dosis, ...comunes, vigenciaDias: null }];
  });
}

/** Requisitos que cubre una actividad `documento`. */
export function requisitosDeActividad(config: ConfigDocumento): readonly RequisitoContratista[] {
  return reglasDeActividad(config).map((r) => r.requisito);
}

export const REGLAS_DOCUMENTOS = {
  /** 10 MB por archivo. */
  maxBytes: 10 * 1024 * 1024,
  /** El tipo se comprueba por los primeros bytes del archivo, no por la extensión. */
  tipos: ['application/pdf', 'image/jpeg', 'image/png'],
  maxMotivo: 500,
  maxNombre: 200,
  /** Cabecera con la clave de la subida (UUID): el reintento del mismo archivo no crea otro (0022). */
  cabeceraIdempotencia: 'Idempotency-Key',
} as const;
export type TipoArchivoDocumento = (typeof REGLAS_DOCUMENTOS.tipos)[number];

// ── Programa (inducción unificada en `/sst`) ─────────────────────────────────────────────────────────────────

export const TIPOS_ACTIVIDAD = ['formato', 'video', 'evaluacion', 'peligros', 'asistencia', 'enlace', 'modulo', 'documento'] as const;
export type TipoActividad = (typeof TIPOS_ACTIVIDAD)[number];

/** Tipos que marca el trabajador (`POST /api/sst/actividades/:id/completar`); los demás se completan solos. */
export const TIPOS_ACTIVIDAD_MANUAL = ['formato', 'enlace'] as const satisfies readonly TipoActividad[];

export const ESTADOS_ACTIVIDAD = ['pendiente', 'en_progreso', 'completada'] as const;

/**
 * Pasos de un módulo (migración 0008), en orden: video (obligatorio), evaluación y peligros (según el módulo) y la
 * asistencia, que se registra sola al terminar los anteriores.
 */
export const PASOS_MODULO = ['video', 'evaluacion', 'peligros', 'asistencia'] as const;
export type PasoModulo = (typeof PASOS_MODULO)[number];

/**
 * Paso en el que se retoma un módulo: el primero sin completar. La asistencia solo cuenta si lleva formulario
 * (`conFormulario`); si no, se registra sola. `'completado'` si no queda nada por hacer. Misma regla en el servidor
 * y en el navegador.
 */
export function pasoActual(
  pasos: readonly {
    readonly paso: PasoModulo;
    readonly estado: (typeof ESTADOS_ACTIVIDAD)[number];
    readonly conFormulario?: true | undefined;
  }[],
): PasoModulo | 'completado' {
  return pasos.find((p) => p.estado !== 'completada' && (p.paso !== 'asistencia' || p.conFormulario))?.paso ?? 'completado';
}

/**
 * Tipos de pregunta de la evaluación (0009): `unica` (una opción), `multiple_exacta` (exactamente el conjunto
 * correcto), `multiple_n` (elegir `seleccionar` opciones válidas), `grupos` (en cada grupo, sus opciones válidas;
 * p. ej. 1 obligación del trabajador + 1 del empleador) y `abierta` (texto; no se califica sola).
 */
export const TIPOS_PREGUNTA = ['unica', 'multiple_exacta', 'multiple_n', 'grupos', 'abierta'] as const;
export type TipoPregunta = (typeof TIPOS_PREGUNTA)[number];

/**
 * ¿Ya eligió las opciones que exige la pregunta? Misma regla en el navegador (habilita "Siguiente") y en el
 * servidor (valida la respuesta): única = 1, varias = al menos 1, elegir N = exactamente N.
 */
export function seleccionCompleta(tipo: 'unica' | 'multiple_exacta' | 'multiple_n', elegidas: number, seleccionar: number | null): boolean {
  if (tipo === 'unica') return elegidas === 1;
  if (tipo === 'multiple_exacta') return elegidas >= 1;
  return elegidas === seleccionar;
}

/** Pregunta por grupos: cada grupo con exactamente las opciones que pide. */
export function gruposCompletos(
  grupos: readonly { readonly id: string; readonly seleccionar: number }[],
  elegidas: (grupoId: string) => number,
): boolean {
  return grupos.every((g) => elegidas(g.id) === g.seleccionar);
}

/** Pregunta abierta: cuenta si tiene texto (sin contar los espacios). */
export function textoAbiertoCompleto(texto: string | null | undefined): boolean {
  return (texto?.trim().length ?? 0) > 0;
}

// ── Versionado del contenido (0016) ─────────────────────────────────────────────────────────────────────────

/** Estado de una versión de evaluación o de programa: una sola publicada (y un solo borrador) por pieza. */
export const ESTADOS_VERSION = ['borrador', 'publicado', 'archivado'] as const;
export type EstadoVersion = (typeof ESTADOS_VERSION)[number];

/** Cómo se aprueba: por puntaje (suma de los puntos de las correctas) o por número de aciertos. */
export const MODOS_NOTA = ['puntaje', 'aciertos'] as const;
export type ModoNota = (typeof MODOS_NOTA)[number];

/** Escala de desempeño del SST-FOR-093 (de 12): 0–7 insatisfactorio, 8–9 bueno, 10–12 alto. */
export const DESEMPENOS = ['insatisfactorio', 'bueno', 'alto'] as const;
export type Desempeno = (typeof DESEMPENOS)[number];
export const ESCALA_DESEMPENO = {
  /** Fracción mínima de correctas (sobre el total de preguntas) para cada nivel. */
  bueno: 8 / 12,
  alto: 10 / 12,
  /** Nota de 0 a 10 (una cifra decimal): correctas × 10 / total. */
  notaMaxima: 10,
} as const;

/** Respuesta abierta: longitud máxima del texto. */
export const MAX_RESPUESTA_ABIERTA = 1000;
export type EstadoActividadValor = (typeof ESTADOS_ACTIVIDAD)[number];

export const FORMATOS_ARCHIVO = ['pdf', 'docx', 'xlsx'] as const;
export type FormatoArchivo = (typeof FORMATOS_ARCHIVO)[number];

export const MODALIDADES_ACTIVIDAD = ['download-sign-email', 'watch-required', 'fill-online', 'read'] as const;
export type ModalidadActividad = (typeof MODALIDADES_ACTIVIDAD)[number];

/** Reportes de actos y condiciones inseguras del portal (trabajadores y contratistas, con sesión). */
export const API_REPORTES = {
  /** POST: crea el reporte (cabecera `Idempotency-Key`). */
  crear: '/api/reportes',
  /** GET: categorías activas y la sede de la persona. */
  formulario: '/api/reportes/formulario',
  mios: '/api/reportes/mios',
  /** POST: la foto (cuerpo = la imagen, con su `Content-Type`), una sola por reporte. */
  foto: (id: string) => `/api/reportes/${encodeURIComponent(id)}/foto`,
  /** GET público: canal configurado (interno o la URL externa) y el código de la empresa. */
  canal: '/api/publico/reportes/canal',
  /** GET público: QR (SVG) de `<origen>/sst/reportes/nuevo?empresa=CODIGO`. */
  qr: '/api/publico/reportes/qr.svg',
} as const;

/** Rutas públicas (sin sesión). */
export const API_PUBLICO = {
  /** GET: verificación de un certificado (`CertificadoPublico`). */
  certificado: (codigo: string) => `/api/publico/certificados/${encodeURIComponent(codigo)}`,
} as const;

// ── Identificación de peligros (paso 3, Fase 3) ──────────────────────────────────────────────────────────────

/** Categorías de peligro de la GTC 45, en el orden en que se muestran. */
export const CATEGORIAS_PELIGRO = [
  'Biológico',
  'Físico',
  'Químico',
  'Psicosocial',
  'Biomecánico',
  'Condiciones de seguridad',
  'Fenómenos naturales',
] as const;
export type CategoriaPeligro = (typeof CATEGORIAS_PELIGRO)[number];

/** Nivel de riesgo que percibe el trabajador (no es la valoración técnica de la matriz). */
export const NIVELES_PELIGRO = ['bajo', 'medio', 'alto'] as const;
export type NivelPeligro = (typeof NIVELES_PELIGRO)[number];

/** Longitudes máximas (las mismas que imponen los `check` de la base). */
export const LIMITES_PELIGROS = {
  area: 120,
  actividad: 160,
  descripcion: 300,
  control: 300,
  observaciones: 1000,
  maxItems: 40,
} as const;

// ── Panel admin (responsable SST, Fase 3) ────────────────────────────────────────────────────────────────────

/** Cookie httpOnly de la sesión del admin (distinta de la del trabajador). */
export const COOKIE_ADMIN = 'sst_admin';

export const REGLAS_ADMIN = {
  /** Horas de la sesión del panel desde que se validó el código (límite duro en el servidor: `sesionAdminVigente`). */
  sesionHoras: 24,
  /** Solicitudes de código por correo dentro de la ventana. */
  maxSolicitudesCodigo: 5,
  /** Códigos equivocados por correo dentro de la ventana. */
  maxFallosCodigo: 5,
  ventanaMinutos: 15,
  /** Vigencia de una solicitud de enlace al correo (la misma del enlace en Supabase Auth: 1 h). */
  enlaceMinutos: 60,
  porPagina: 20,
  /** Filas por importación CSV. */
  maxFilasCsv: 2000,
  /** Vida del enlace firmado a un formato enviado. */
  segundosEnlaceFormato: 60,
  /** Motivo del retiro de una persona (texto corto). */
  minMotivoRetiro: 3,
  maxMotivoRetiro: 200,
} as const;

/** Ruta de ingreso del trabajador (destino del QR de acceso: `?empresa=CODIGO`). Los QR antiguos
 * (`/sst/capacitacion/ingresar`) llegan aquí por una redirección 301. */
export const RUTA_INGRESO_TRABAJADOR = '/sst/ingresar';

/**
 * Destino del enlace del correo del admin (Supabase Auth redirige aquí con `?solicitud=<id>&code=<auth_code>`).
 * Es fijo: `emailRedirectTo = ${PUBLIC_SITE_URL}${RUTA_CONFIRMAR_ENLACE_ADMIN}?solicitud=<id>`.
 */
export const RUTA_CONFIRMAR_ENLACE_ADMIN = '/admin/auth/confirmar';

/** `vencido`: su certificado venció y aún no tiene el de la reinducción (0032). */
export const ESTADOS_TRABAJADOR = ['sin_iniciar', 'en_progreso', 'completado', 'vencido'] as const;
export type EstadoTrabajador = (typeof ESTADOS_TRABAJADOR)[number];

/**
 * Filtro de la lista: los estados, `por_vencer` (completado cuyo certificado entra en el plazo de aviso) y el plazo de la
 * capacitación (0033): `plazo_por_vencer` y `plazo_vencido`.
 */
export const FILTROS_ESTADO_TRABAJADOR = [...ESTADOS_TRABAJADOR, 'por_vencer', 'plazo_por_vencer', 'plazo_vencido'] as const;
export type FiltroEstadoTrabajador = (typeof FILTROS_ESTADO_TRABAJADOR)[number];

// Recordatorios, vencimiento (0032) y plazo de la capacitación (0033): sin zod, también en el navegador.
export * from './plazos/reglasPlazos.ts';

export const TIPOS_TRABAJADOR = ['Trabajador', 'Contratista'] as const;
export type TipoTrabajador = (typeof TIPOS_TRABAJADOR)[number];

/** Situación en la empresa (0031): no confundir con el avance (`ESTADOS_TRABAJADOR`). */
export const SITUACIONES_PERSONA = ['activo', 'retirado'] as const;
export type SituacionPersonaId = (typeof SITUACIONES_PERSONA)[number];

/** Listas aparte de la principal (que solo trae a las personas activas y reales). */
export const FILTROS_SITUACION = ['retirados', 'prueba'] as const;
export type FiltroSituacion = (typeof FILTROS_SITUACION)[number];

/** Filtros de la lista de trabajadores (query string de `GET /api/admin/trabajadores`). */
export interface FiltrosTrabajadoresQuery {
  readonly buscar?: string | undefined;
  readonly estado?: FiltroEstadoTrabajador | undefined;
  readonly tipo?: TipoTrabajador | undefined;
  readonly formatosPendientes?: boolean | undefined;
  /** Sin valor: personas activas que no son de prueba. */
  readonly situacion?: FiltroSituacion | undefined;
  /** Estado de la inducción de trabajadores y contratistas (0041). */
  readonly induccion?: string | undefined;
  readonly incluirPrueba?: boolean | undefined;
  readonly pagina?: number | undefined;
}

/** Query string sin depender de `URLSearchParams` (este paquete no carga los tipos del DOM). */
function conQuery(path: string, filtros: FiltrosTrabajadoresQuery): string {
  const pares: [string, string][] = [];
  const { pagina = 1, formatosPendientes, incluirPrueba, ...resto } = filtros;
  const valores = { ...resto, formatosPendientes: formatosPendientes && '1', incluirPrueba: incluirPrueba && '1' };
  for (const [clave, valor] of Object.entries(valores)) if (valor) pares.push([clave, valor]);
  if (pagina > 1) pares.push(['pagina', String(pagina)]);
  const qs = pares.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return qs ? `${path}?${qs}` : path;
}

/** Rutas de la API del panel admin (todas filtradas por la empresa del admin). */
export const API_ADMIN = {
  solicitarCodigo: '/api/admin/login/solicitar',
  verificarCodigo: '/api/admin/login/verificar',
  /** POST `{solicitud, code}`: canjea el enlace del correo (lo llama la página `/admin/auth/confirmar`). */
  confirmarEnlace: '/api/admin/login/enlace',
  /** POST `{}`: cierra la sesión del panel en este navegador. */
  logout: '/api/admin/auth/salir',
  me: '/api/admin/me',
  resumen: '/api/admin/resumen',
  trabajadores: (filtros: FiltrosTrabajadoresQuery = {}) => conQuery('/api/admin/trabajadores', filtros),
  trabajador: (id: string) => `/api/admin/trabajadores/${encodeURIComponent(id)}`,
  importar: '/api/admin/trabajadores/importar',
  reiniciar: (id: string) => `/api/admin/trabajadores/${encodeURIComponent(id)}/reiniciar`,
  /** Situación (trabajadores y contratistas, solo rol `sst`): POST `{motivo}` · POST `{}` · PATCH `{esPrueba}`. */
  retirar: (id: string) => `/api/admin/trabajadores/${encodeURIComponent(id)}/retirar`,
  reactivar: (id: string) => `/api/admin/trabajadores/${encodeURIComponent(id)}/reactivar`,
  marcarPrueba: (id: string) => `/api/admin/trabajadores/${encodeURIComponent(id)}/prueba`,
  revocar: (codigo: string) => `/api/admin/certificados/${encodeURIComponent(codigo)}/revocar`,
  certificadoPdf: (codigo: string, vista = false) => `/api/admin/certificados/${encodeURIComponent(codigo)}/pdf${vista ? '?vista=1' : ''}`,
  exportarCumplimiento: '/api/admin/exportar/cumplimiento.csv',
  exportarPeligros: '/api/admin/exportar/peligros.csv',
  exportarMatrizSociodemografica: '/api/admin/exportar/matriz-sociodemografica.xlsx',
  peligros: '/api/admin/peligros',
  /** SVG del QR de acceso de los trabajadores (`/sst/ingresar?empresa=CODIGO`). */
  qrAcceso: '/api/admin/qr-acceso.svg',
  // Notificaciones del panel: bandeja (cada admin, las suyas) y reglas (solo rol `sst`).
  notificaciones: (filtros: FiltrosNotificacionesQuery = {}) => `/api/admin/notificaciones${queryNotificaciones(filtros)}`,
  notificacionesConteo: '/api/admin/notificaciones/conteo',
  notificacionLeer: (id: string) => `/api/admin/notificaciones/${encodeURIComponent(id)}/leer`,
  notificacionesLeerTodas: '/api/admin/notificaciones/leer-todas',
  notificacionesReglas: '/api/admin/notificaciones/reglas',
  /** POST `{}`: enlace firmado de vida corta al PDF de un formato enviado (`EnlaceFormato`; auditado). */
  formatoEnlace: (trabajadorId: string, formatoId: string) =>
    `/api/admin/trabajadores/${encodeURIComponent(trabajadorId)}/formatos/${encodeURIComponent(formatoId)}/enlace`,
  /** GET: el PDF de un enlace firmado (vence en `REGLAS_ADMIN.segundosEnlaceFormato`; exige además la sesión). */
  formatoArchivo: (token: string) => `/api/admin/formatos/archivo?t=${encodeURIComponent(token)}`,
  // ── Contratistas (0014) ──
  contratistas: (filtros: FiltrosContratistasQuery = {}) => {
    const pares = Object.entries(filtros).filter((par): par is [string, string] => typeof par[1] === 'string' && par[1] !== '');
    const qs = pares.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
    return qs ? `/api/admin/contratistas?${qs}` : '/api/admin/contratistas';
  },
  contratista: (id: string) => `/api/admin/contratistas/${encodeURIComponent(id)}`,
  /** POST: `aprobar` y `aceptar-novedad` con `{}`; `rechazar` con `{motivo}`. */
  contratistaRequisito: (id: string, requisito: string, accion: AccionRequisito) =>
    `/api/admin/contratistas/${encodeURIComponent(id)}/requisitos/${encodeURIComponent(requisito)}/${accion}`,
  /** POST `{}`: enlace firmado de vida corta a un archivo adjunto (auditado). */
  contratistaArchivoEnlace: (archivoId: string) => `/api/admin/contratistas/archivos/${encodeURIComponent(archivoId)}/enlace`,
  /** POST `{}`: concepto de aptitud médica del soporte (`ConceptoMedico`; solo `sst`, auditado). */
  contratistaArchivoConcepto: (archivoId: string) => `/api/admin/contratistas/archivos/${encodeURIComponent(archivoId)}/concepto`,
  /** POST `RevisarDosis`: aprobar o rechazar una dosis (solo `sst`). */
  contratistaDosisRevision: (id: string, archivoId: string) =>
    `/api/admin/contratistas/${encodeURIComponent(id)}/vacunas/dosis/${encodeURIComponent(archivoId)}/revision`,
  /** GET · PUT `ConfigVacunas` (solo `sst`). */
  configVacunas: '/api/admin/configuracion/vacunas',
  contratistaArchivo: (token: string) => `/api/admin/contratistas/archivo?t=${encodeURIComponent(token)}`,
  // Reportes de actos y condiciones inseguras (rol `sst` gestiona; `consulta` solo ve)
  reportes: (filtros: FiltrosReportesQuery = {}) => `/api/admin/reportes${queryReportes(filtros)}`,
  reporte: (id: string) => `/api/admin/reportes/${encodeURIComponent(id)}`,
  /** POST: enlace firmado de 60 s a la foto. */
  reporteFotoEnlace: (id: string) => `/api/admin/reportes/${encodeURIComponent(id)}/foto/enlace`,
  reporteFoto: (token: string) => `/api/admin/reportes/foto?t=${encodeURIComponent(token)}`,
  /** GET: categorías y canal · POST categorias: crea · PATCH categorias/:id · PUT categorias/orden · PUT canal. */
  reportesConfiguracion: '/api/admin/reportes/configuracion',
  reporteCategorias: '/api/admin/reportes/categorias',
  reporteCategoria: (id: string) => `/api/admin/reportes/categorias/${encodeURIComponent(id)}`,
  reporteCategoriasOrden: '/api/admin/reportes/categorias/orden',
  reporteCanal: '/api/admin/reportes/canal',
  /** Recordatorios, vigencia del certificado y reinducción (solo rol `sst`). GET · PUT. */
  plazos: '/api/admin/plazos',
  /** Plazo para completar la capacitación (0033): GET · PUT `ConfigPlazoCapacitacion` (solo `sst`). */
  plazoCapacitacion: '/api/admin/plazos/capacitacion',
  /** POST `{}`: fija hoy + días a las pendientes sin fecha (`AplicarPlazoResultado`; solo `sst`). */
  plazoCapacitacionAplicar: '/api/admin/plazos/capacitacion/aplicar',
  /** GET `{ porVencer, vencidos }` para el resumen (cualquier admin). */
  plazoCapacitacionResumen: '/api/admin/plazos/capacitacion/resumen',
  /** GET `PlazoPersona` (cualquier admin) · POST `{ fechaLimite }` para ampliarlo (solo `sst`). */
  plazoPersona: (id: string) => `/api/admin/trabajadores/${encodeURIComponent(id)}/plazo`,
  // Logo, firmas y cargos de los certificados (solo rol `sst`)
  /** GET: configuración · PUT: guarda lo que cambia. */
  empresa: '/api/admin/empresa',
  /** POST: PDF de muestra con los cambios sin guardar. */
  empresaVistaPrevia: '/api/admin/empresa/vista-previa',
  empresaImagen: (tipo: ImagenEmpresa, version: string) => `/api/admin/empresa/imagenes/${tipo}?v=${encodeURIComponent(version)}`,
  /** POST `{vigenciaMeses?}`: genera el certificado de ingreso. */
  contratistaCertificado: (id: string) => `/api/admin/contratistas/${encodeURIComponent(id)}/certificado`,
  /** POST `{correos}`: envía el certificado por correo (si hay proveedor configurado). */
  contratistaCertificadoEnviar: (id: string) => `/api/admin/contratistas/${encodeURIComponent(id)}/certificado/enviar`,
  exportarContratistas: '/api/admin/exportar/contratistas.csv',
  // Gestor de contenido (rol `sst` edita; `consulta` solo ve)
  evaluaciones: '/api/admin/contenido/evaluaciones',
  /** GET: versiones publicada y borrador de la evaluación del curso (con las claves: solo el panel). */
  evaluacion: (cursoId: string) => `/api/admin/contenido/evaluaciones/${encodeURIComponent(cursoId)}`,
  /** POST `{}`: crea (o devuelve) el borrador · PATCH: configuración · DELETE: descarta el borrador. */
  evaluacionBorrador: (cursoId: string) => `/api/admin/contenido/evaluaciones/${encodeURIComponent(cursoId)}/borrador`,
  /** POST: agrega una pregunta al borrador. */
  evaluacionPreguntas: (cursoId: string) => `/api/admin/contenido/evaluaciones/${encodeURIComponent(cursoId)}/borrador/preguntas`,
  /** PATCH: reemplaza la pregunta · DELETE: la quita del borrador. */
  evaluacionPregunta: (cursoId: string, preguntaId: string) =>
    `/api/admin/contenido/evaluaciones/${encodeURIComponent(cursoId)}/borrador/preguntas/${encodeURIComponent(preguntaId)}`,
  /** POST `{direccion}`: sube o baja la pregunta. */
  evaluacionPreguntaMover: (cursoId: string, preguntaId: string) =>
    `/api/admin/contenido/evaluaciones/${encodeURIComponent(cursoId)}/borrador/preguntas/${encodeURIComponent(preguntaId)}/mover`,
  /** GET: el borrador como lo vería el trabajador (sin claves). */
  evaluacionVistaPrevia: (cursoId: string) => `/api/admin/contenido/evaluaciones/${encodeURIComponent(cursoId)}/borrador/vista-previa`,
  /** GET: cambios frente a la publicada y errores que impiden publicar. */
  evaluacionResumen: (cursoId: string) => `/api/admin/contenido/evaluaciones/${encodeURIComponent(cursoId)}/borrador/resumen`,
  /** POST `{}`: publica el borrador (la publicada pasa a archivada). */
  evaluacionPublicar: (cursoId: string) => `/api/admin/contenido/evaluaciones/${encodeURIComponent(cursoId)}/borrador/publicar`,
  /** GET: los programas de la empresa (uno por audiencia) con su versión publicada y su borrador. */
  programas: '/api/admin/contenido/programas',
  /** GET: detalle del programa de la audiencia (publicada, borrador, catálogo, cursos y formatos). */
  programa: (audiencia: string) => `/api/admin/contenido/programas/${encodeURIComponent(audiencia)}`,
  /** POST `{}`: crea el borrador (copia de la publicada) · DELETE: lo descarta. */
  programaBorrador: (audiencia: string) => `/api/admin/contenido/programas/${encodeURIComponent(audiencia)}/borrador`,
  /** POST: agrega un formato existente o un requisito al borrador. */
  programaActividades: (audiencia: string) => `/api/admin/contenido/programas/${encodeURIComponent(audiencia)}/borrador/actividades`,
  /** PATCH: textos, obligatoria, módulo o requisito · DELETE: la quita del borrador. */
  programaActividad: (audiencia: string, actividadId: string) =>
    `/api/admin/contenido/programas/${encodeURIComponent(audiencia)}/borrador/actividades/${encodeURIComponent(actividadId)}`,
  /** POST `{direccion}`: sube o baja la actividad dentro de su sección. */
  programaActividadMover: (audiencia: string, actividadId: string) =>
    `/api/admin/contenido/programas/${encodeURIComponent(audiencia)}/borrador/actividades/${encodeURIComponent(actividadId)}/mover`,
  /** GET: resumen de cambios del borrador frente a la publicada. */
  programaResumen: (audiencia: string) => `/api/admin/contenido/programas/${encodeURIComponent(audiencia)}/borrador/resumen`,
  /** POST `{}`: publica el borrador (quien ya empezó sigue con su versión). */
  programaPublicar: (audiencia: string) => `/api/admin/contenido/programas/${encodeURIComponent(audiencia)}/borrador/publicar`,
  /** PATCH `{ayudas}`: textos de ayuda de los campos de un formato digital existente. */
  formatoAyudas: (formatoId: string) => `/api/admin/contenido/formatos/${encodeURIComponent(formatoId)}/ayudas`,
  /** GET: videos, módulos y si Stream está configurado. */
  videos: '/api/admin/contenido/videos',
  /** POST `{titulo}`: pide a Stream una URL de subida de un solo uso (el navegador sube directo a Stream). */
  videoSubida: '/api/admin/contenido/videos/subida',
  /** POST `{titulo, streamUid, duracionSeg?}`: registra un Video ID pegado a mano. */
  videoManual: '/api/admin/contenido/videos/manual',
  /** PATCH `{titulo?, porcentajeMinimo?}`. */
  video: (videoId: string) => `/api/admin/contenido/videos/${encodeURIComponent(videoId)}`,
  /** POST `{}`: consulta a Stream el estado (procesando → listo), la duración y la miniatura. */
  videoActualizar: (videoId: string) => `/api/admin/contenido/videos/${encodeURIComponent(videoId)}/actualizar`,
  /** PUT `{videoId | null}`: asigna (o quita) el video del módulo. */
  moduloVideo: (cursoId: string) => `/api/admin/contenido/modulos/${encodeURIComponent(cursoId)}/video`,
} as const;

/** Estado de un video de Stream en el gestor. */
export const ESTADOS_VIDEO = ['subiendo', 'procesando', 'listo', 'error'] as const;
export type EstadoVideo = (typeof ESTADOS_VIDEO)[number];

/** Subida directa a Cloudflare Stream (POST básico, sin tus: archivos de hasta 200 MB). */
export const REGLAS_VIDEO = {
  maxBytes: 200 * 1024 * 1024,
  maxDuracionSeg: 3600,
  tipos: ['video/mp4', 'video/quicktime', 'video/webm', 'video/x-matroska'],
  porcentajeMinimo: { min: 50, max: 100, defecto: 95 },
} as const;

/** Dirección al reordenar (subir / bajar, sin arrastrar). */
export const DIRECCIONES = ['subir', 'bajar'] as const;
export type Direccion = (typeof DIRECCIONES)[number];

/** Límites del editor de evaluaciones. */
export const REGLAS_CONTENIDO = {
  maxOpciones: 20,
  maxPreguntas: 100,
  maxPuntos: 1000,
  maxEnunciado: 500,
  maxTextoOpcion: 300,
} as const;

// ── Panel de contratistas (0014) ────────────────────────────────────────────────────────────────────────────

export const REGLAS_CONTRATISTAS = {
  vigenciaMesesDefecto: 12,
  vigenciaMesesMax: 36,
  /** Alertas: certificados de ingreso y documentos (seguridad social, ARL, aptitud médica) que vencen en estos días o menos. */
  diasAlerta: 15,
  maxCorreos: 5,
  maxMotivoRechazo: 500,
} as const;

/** Columnas del semáforo de la tabla de contratistas. */
export const COLUMNAS_CONTRATISTA = [
  'induccion',
  'formatos',
  'cedula',
  'seguridad_social',
  'arl_afiliacion',
  'aptitud_medica',
  'entrega_epp',
  'induccion_empresa',
  'vacunas',
] as const;
export type ColumnaContratista = (typeof COLUMNAS_CONTRATISTA)[number];

/** `ok` aprobado/hecho · `revision` espera al responsable SST · `alerta` rechazado o novedad · `pendiente`. */
export const SEMAFOROS = ['ok', 'revision', 'alerta', 'pendiente'] as const;
export type Semaforo = (typeof SEMAFOROS)[number];

/** Estado global del contratista en el panel. */
export const ESTADOS_CONTRATISTA = ['pendiente', 'en_revision', 'listo', 'certificado', 'vencido'] as const;
export type EstadoContratista = (typeof ESTADOS_CONTRATISTA)[number];

export const ACCIONES_REQUISITO = ['aprobar', 'rechazar', 'aceptar-novedad'] as const;
export type AccionRequisito = (typeof ACCIONES_REQUISITO)[number];

export interface FiltrosContratistasQuery {
  readonly empresa?: string | undefined;
  readonly estado?: EstadoContratista | undefined;
  readonly novedades?: '1' | undefined;
  readonly q?: string | undefined;
}

/** Roles del panel: `sst` ve los datos sensibles (SST-FOR-057); `consulta`, solo el cumplimiento. */
export const ROLES_ADMIN = ['sst', 'consulta'] as const;
export type RolAdmin = (typeof ROLES_ADMIN)[number];
