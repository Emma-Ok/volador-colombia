import type { StreamCliente } from '../puertos/stream.ts';
import type { Repositories } from '../puertos/index.ts';
import { createAdminAuthService, type AdminAuthService } from './adminAuth.ts';
import { createAdminContratistasService, type AdminContratistasService } from './adminContratistas.ts';
import { createAdminService, type AdminService } from './admin.ts';
import { createAdminInduccionService, type AdminInduccionService } from './adminInduccion.ts';
import { correoDeshabilitado, type CorreoService } from '../puertos/correo.ts';
import { createContenidoProgramasService, type ContenidoProgramasService } from './contenidoProgramas.ts';
import { createContenidoService, type ContenidoService } from './contenido.ts';
import { createAuthService, type AuthService } from './acceso.ts';
import { createCertificadoService, type CertificadoService } from './certificados.ts';
import { createContratistasService, type ContratistasService } from './contratistas.ts';
import { createCursosService, type CursosService, type VideoProveedor } from './cursos.ts';
import { aleatorioSeguro, createEvaluacionService, type EvaluacionService } from './evaluacion.ts';
import { createFormatosService, crearNotificadorCorreo, type FormatosService, type NotificadorFormatos } from './formatos.ts';
import { createPeligrosService, type PeligrosService } from './peligros.ts';
import { createProgramaService, type ProgramaService } from './programa.ts';
import { createProgresoService, type ProgresoService } from './progreso.ts';
import { createNotificacionesService, type NotificacionesService } from './notificaciones.ts';
import { createReportesService, type ReportesService } from './reportes.ts';
import { createAdminReportesService, type AdminReportesService } from './adminReportes.ts';
import { createSituacionService, type SituacionService } from './situacion.ts';
import { createRespuestasEvaluacionService, type RespuestasEvaluacionService } from './respuestasEvaluacion.ts';
import { createAvisosService, type AvisosService } from './avisos.ts';
import { createPlazosService, type PlazosService } from './plazos.ts';
import { createPlazoCapacitacionService, type PlazoCapacitacionService } from './plazoCapacitacion.ts';
import { createTareasDiariasService, type TareasDiariasService } from './tareasDiarias.ts';
import { createAsistenciaService, type AsistenciaService } from './asistencia.ts';
import { createAdminAsistenciaService, type AdminAsistenciaService } from './adminAsistencia.ts';
import { createAdminPreregistroService, type AdminPreregistroService } from './adminPreregistro.ts';
import { createContenidoFormularioService, type ContenidoFormularioService } from './contenidoFormulario.ts';
import { createVacunasService, type VacunasService } from './vacunas.ts';
import { createAdminEmpresaService, type AdminEmpresaService } from './adminEmpresa.ts';

export interface Services {
  readonly auth: AuthService;
  readonly cursos: CursosService;
  readonly progreso: ProgresoService;
  readonly evaluacion: EvaluacionService;
  readonly certificado: CertificadoService;
  readonly peligros: PeligrosService;
  readonly programa: ProgramaService;
  readonly contratistas: ContratistasService;
  readonly formatos: FormatosService;
  readonly adminAuth: AdminAuthService;
  readonly admin: AdminService;
  readonly adminInduccion: AdminInduccionService;
  /** Retirar, reactivar y marcar como prueba (rol sst). */
  readonly situacion: SituacionService;
  /** Respuestas de las evaluaciones de una persona (solo lectura, rol sst, auditado). */
  readonly respuestasEvaluacion: RespuestasEvaluacionService;
  readonly adminContratistas: AdminContratistasService;
  /** Gestor de contenido del panel (evaluaciones, videos y programas versionados). */
  readonly contenido: ContenidoService;
  /** Editor de programas (borrador por audiencia) y textos de ayuda de los formatos. */
  readonly contenidoProgramas: ContenidoProgramasService;
  /** El panel muestra "Correo pendiente de configurar" si está deshabilitado. */
  readonly correo: CorreoService;
  /** Bandeja de notificaciones del admin y reglas por evento (rol sst). */
  readonly notificaciones: NotificacionesService;
  /** Reportes de actos y condiciones inseguras: portal (crear, foto, mis reportes) y canal público. */
  readonly reportes: ReportesService;
  /** Gestión de los reportes en el panel (consulta lee; sst gestiona y configura). */
  readonly adminReportes: AdminReportesService;
  /** Logo, firmas y cargos de los certificados (solo rol sst). */
  readonly adminEmpresa: AdminEmpresaService;
  /** Formulario de asistencia de cada módulo (portal). */
  readonly asistencia: AsistenciaService;
  /** Asistencias de una persona, CSV por módulo y empresas de origen (solo rol sst, auditado). */
  readonly adminAsistencia: AdminAsistenciaService;
  /** Corrección del pre-registro de una persona (solo rol sst, auditado). */
  readonly adminPreregistro: AdminPreregistroService;
  /** Formulario de asistencia del módulo en el borrador del programa. */
  readonly contenidoFormulario: ContenidoFormularioService;
  /** Bandeja del trabajador y del contratista. */
  readonly avisos: AvisosService;
  /** Recordatorios, vigencia del certificado y reinducción (solo rol sst). */
  readonly plazos: PlazosService;
  /** Esquema de vacunas de los contratistas (solo rol sst) y avisos de dosis atrasadas. */
  readonly vacunas: VacunasService;
  /** Plazo para completar la capacitación (0033): configuración, ficha, resumen y banner del portal. */
  readonly plazoCapacitacion: PlazoCapacitacionService;
  /** Tarea diaria del cron: avisos de vencimiento, reinducciones y recordatorios. */
  readonly tareasDiarias: TareasDiariasService;
}

export interface ServicesConfig {
  /** URL pública del portal (QR de verificación del certificado). */
  readonly publicSiteUrl: string;
  /**
   * Clave del HMAC de la cédula en `login_eventos` (límite de fallos por cédula sin guardarla). En el Worker, la
   * service role: secreta y ya configurada en cada ambiente (si rota, los contadores de 15 min empiezan de cero).
   */
  readonly claveHmacLogin: string;
  /** Video del recorrido de contratistas en Cloudflare Stream (`VIDEO_PROVIDER=stream` + `CF_STREAM_VIDEO_ID`). */
  readonly videoContratistas?: VideoProveedor | undefined;
  /** `PUBLIC_STREAM_CUSTOMER_CODE`: con él, los videos de Stream se reproducen por HLS en el reproductor propio. */
  readonly streamCustomerCode?: string | undefined;
  /** Aviso al responsable SST cuando llega un formato (EMAIL_ENABLED; apagado por defecto). */
  readonly notificador?: NotificadorFormatos;
  /** Envío del certificado de ingreso por correo (Resend). Sin configurar: deshabilitado. */
  readonly correo?: CorreoService;
  /** Cloudflare Stream del gestor de videos (`CF_ACCOUNT_ID` + `CF_STREAM_API_TOKEN`); sin ellos, `null`. */
  readonly stream?: StreamCliente | null;
  /** Repositorios del gestor de contenido (en el Worker, sin caché). Por defecto, los mismos de los demás servicios. */
  readonly reposGestor?: Repositories;
  readonly ahora?: () => Date;
  readonly aleatorio?: () => number;
  readonly bytesAleatorios?: (n: number) => Uint8Array;
}

type Comunes = ReturnType<typeof serviciosComunes>;

/** Servicios que usan otros (reloj, azar, correo, certificado, programa y progreso). */
function serviciosComunes(repos: Repositories, config: ServicesConfig) {
  const ahora = config.ahora ?? (() => new Date());
  const aleatorio = config.aleatorio ?? aleatorioSeguro;
  const correo = config.correo ?? correoDeshabilitado;
  const notificaciones = createNotificacionesService({ notificaciones: repos.notificaciones, auditoria: repos.auditoria, ahora });
  const certificado = createCertificadoService({
    empresas: repos.empresas,
    trabajadores: repos.trabajadores,
    certificados: repos.certificados,
    archivos: repos.archivos,
    ahora,
    publicSiteUrl: config.publicSiteUrl,
    marca: repos.marca,
    notificador: notificaciones,
    ...(config.bytesAleatorios ? { bytesAleatorios: config.bytesAleatorios } : {}),
  });
  const programa = createProgramaService({
    programas: repos.programas,
    progreso: repos.progreso,
    evaluacion: repos.evaluacion,
    peligros: repos.peligros,
    formatos: repos.formatos,
    contratistas: repos.contratistas,
    vacunas: repos.vacunas,
    asistencias: repos.asistencias,
    certificados: repos.certificados,
    certificado,
    ahora,
  });
  const progreso = createProgresoService({ cursos: repos.cursos, progreso: repos.progreso, programa, ahora });
  return { ahora, aleatorio, correo, notificaciones, certificado, programa, progreso };
}

/** Recorrido del trabajador y del contratista. */
function serviciosDelTrabajador(
  repos: Repositories,
  config: ServicesConfig,
  comunes: Comunes,
): Pick<Services, 'auth' | 'cursos' | 'progreso' | 'evaluacion' | 'certificado' | 'peligros' | 'programa' | 'contratistas' | 'formatos'> {
  const { ahora, aleatorio, certificado, programa, progreso, notificaciones } = comunes;
  return {
    auth: createAuthService({
      empresas: repos.empresas,
      trabajadores: repos.trabajadores,
      sesiones: repos.sesiones,
      loginEventos: repos.loginEventos,
      claveHmacLogin: config.claveHmacLogin,
      ahora,
    }),
    cursos: createCursosService({
      cursos: repos.cursos,
      progreso,
      programa,
      videoContratistas: config.videoContratistas,
      streamCustomerCode: config.streamCustomerCode,
    }),
    progreso,
    evaluacion: createEvaluacionService({
      cursos: repos.cursos,
      progreso: repos.progreso,
      evaluacion: repos.evaluacion,
      programa,
      notificador: notificaciones,
      ahora,
      aleatorio,
    }),
    certificado,
    peligros: createPeligrosService({
      cursos: repos.cursos,
      evaluacion: repos.evaluacion,
      peligros: repos.peligros,
      trabajadores: repos.trabajadores,
      empresas: repos.empresas,
      programa,
      notificador: notificaciones,
    }),
    programa,
    contratistas: createContratistasService({
      contratistas: repos.contratistas,
      vacunas: repos.vacunas,
      programa,
      notificador: notificaciones,
      ahora,
      ...(config.bytesAleatorios ? { bytesAleatorios: config.bytesAleatorios } : {}),
    }),
    formatos: createFormatosService({
      formatos: repos.formatos,
      trabajadores: repos.trabajadores,
      empresas: repos.empresas,
      empresasContratistas: repos.empresasContratistas,
      marca: repos.marca,
      programa,
      notificador: config.notificador ?? crearNotificadorCorreo(false),
      notificaciones,
      claveHmac: config.claveHmacLogin,
      ahora,
      ...(config.bytesAleatorios ? { bytesAleatorios: config.bytesAleatorios } : {}),
    }),
  };
}

/** Gestor de contenido del panel: evaluaciones, videos y programas. */
function serviciosDeContenido(
  repos: Repositories,
  config: ServicesConfig,
  { aleatorio }: Comunes,
): Pick<Services, 'contenidoProgramas' | 'contenidoFormulario' | 'contenido'> {
  const contenidoProgramas = createContenidoProgramasService({
    programas: repos.programas,
    contenido: repos.contenido,
    cursos: repos.cursos,
    evaluacion: repos.evaluacion,
    peligros: repos.peligros,
    videos: repos.videos,
    formatos: repos.formatos,
    auditoria: repos.auditoria,
  });
  return {
    contenidoProgramas,
    contenidoFormulario: createContenidoFormularioService({ contenidoProgramas, contenido: repos.contenido, auditoria: repos.auditoria }),
    contenido: createContenidoService({
      cursos: repos.cursos,
      evaluacion: repos.evaluacion,
      contenido: repos.contenido,
      auditoria: repos.auditoria,
      videos: repos.videos,
      programas: repos.programas,
      stream: config.stream ?? null,
      aleatorio,
    }),
  };
}

/** Panel del responsable SST. */
function serviciosDelPanel(
  repos: Repositories,
  config: ServicesConfig,
  comunes: Comunes,
): Pick<Services, 'adminAuth' | 'admin' | 'adminInduccion' | 'situacion' | 'adminContratistas' | 'correo' | 'notificaciones'> {
  const { ahora, correo, certificado, programa, notificaciones } = comunes;
  const situacion = createSituacionService({
    situaciones: repos.situaciones,
    sesiones: repos.sesiones,
    auditoria: repos.auditoria,
    ahora,
  });
  return {
    situacion,
    adminAuth: createAdminAuthService({
      admins: repos.admins,
      adminSesiones: repos.adminSesiones,
      otpEventos: repos.otpEventos,
      codigoCorreo: repos.codigoCorreo,
      enlacesAdmin: repos.enlacesAdmin,
      auditoria: repos.auditoria,
      ahora,
      publicSiteUrl: config.publicSiteUrl,
    }),
    admin: createAdminService({
      cursos: repos.cursos,
      trabajadores: repos.trabajadores,
      progreso: repos.progreso,
      evaluacion: repos.evaluacion,
      peligros: repos.peligros,
      consultas: repos.consultasAdmin,
      auditoria: repos.auditoria,
      certificado,
      certificados: repos.certificados,
      programas: repos.programas,
      programa,
      formatos: repos.formatos,
      empresasContratistas: repos.empresasContratistas,
      situaciones: repos.situaciones,
      situacion,
      ahora,
      publicSiteUrl: config.publicSiteUrl,
      claveEnlaces: config.claveHmacLogin,
    }),
    adminInduccion: createAdminInduccionService({
      programas: repos.programas,
      programa,
      trabajadores: repos.trabajadores,
      peligros: repos.peligros,
      evaluacion: repos.evaluacion,
      consultas: repos.consultasAdmin,
      auditoria: repos.auditoria,
      ahora,
    }),
    adminContratistas: createAdminContratistasService({
      trabajadores: repos.trabajadores,
      situacion,
      contratistas: repos.contratistas,
      vacunas: repos.vacunas,
      avisos: repos.avisos,
      empresasContratistas: repos.empresasContratistas,
      programas: repos.programas,
      programa,
      evaluacion: repos.evaluacion,
      formatos: repos.formatos,
      certificados: repos.certificados,
      certificado,
      auditoria: repos.auditoria,
      correo,
      ahora,
      claveEnlaces: config.claveHmacLogin,
    }),
    correo,
    notificaciones,
  };
}

/** Reportes de actos y condiciones inseguras: portal y panel. */
function serviciosDeReportes(
  repos: Repositories,
  config: ServicesConfig,
  { ahora, notificaciones }: Comunes,
): Pick<Services, 'reportes' | 'adminReportes'> {
  return {
    reportes: createReportesService({
      reportes: repos.reportes,
      notificador: notificaciones,
      ahora,
      ...(config.bytesAleatorios ? { bytesAleatorios: config.bytesAleatorios } : {}),
    }),
    adminReportes: createAdminReportesService({
      reportes: repos.reportes,
      auditoria: repos.auditoria,
      ahora,
      claveEnlaces: config.claveHmacLogin,
    }),
  };
}

/** Recordatorios, vencimientos y reinducción (0032). */
function serviciosDePlazos(
  repos: Repositories,
  { ahora, programa }: Comunes,
): Pick<Services, 'avisos' | 'plazos' | 'vacunas' | 'tareasDiarias'> {
  const { avisos, plazos, notificaciones, auditoria, tareas, contratistas, programas } = repos;
  const vacunas = createVacunasService({ vacunas: repos.vacunas, contratistas, programas, programa, avisos, ahora });
  return {
    avisos: createAvisosService({ avisos, ahora }),
    plazos: createPlazosService({ plazos, notificaciones, auditoria, ahora }),
    vacunas,
    tareasDiarias: createTareasDiariasService({ tareas, plazos, avisos, notificaciones, vacunas, ahora }),
  };
}

/** Registro de asistencia (0034): portal y panel. */
function serviciosDeAsistencia(
  repos: Repositories,
  { ahora, programa, notificaciones }: Comunes,
): Pick<Services, 'asistencia' | 'adminAsistencia'> {
  const { asistencias, empresasOrigen, empresas, situaciones, cursos, auditoria } = repos;
  return {
    asistencia: createAsistenciaService({ asistencias, empresasOrigen, programa, auditoria, notificador: notificaciones, ahora }),
    adminAsistencia: createAdminAsistenciaService({ asistencias, empresasOrigen, empresas, situaciones, cursos, auditoria }),
  };
}

/** Composición de servicios sobre cualquier implementación de los repositorios (Supabase o dobles de prueba). */
export function createServices(repos: Repositories, config: ServicesConfig): Services {
  const comunes = serviciosComunes(repos, config);
  const panel = serviciosDelPanel(repos, config, comunes);
  return {
    ...serviciosDelTrabajador(repos, config, comunes),
    ...panel,
    plazoCapacitacion: createPlazoCapacitacionService({
      plazoCapacitacion: repos.plazoCapacitacion,
      situaciones: repos.situaciones,
      situacion: panel.situacion,
      auditoria: repos.auditoria,
      ahora: comunes.ahora,
    }),
    ...serviciosDeContenido(config.reposGestor ?? repos, config, comunes),
    ...serviciosDeReportes(repos, config, comunes),
    ...serviciosDePlazos(repos, comunes),
    ...serviciosDeAsistencia(repos, comunes),
    adminPreregistro: createAdminPreregistroService({
      asistencias: repos.asistencias,
      empresasOrigen: repos.empresasOrigen,
      situacion: panel.situacion,
      auditoria: repos.auditoria,
    }),
    respuestasEvaluacion: createRespuestasEvaluacionService({
      respuestasEvaluacion: repos.respuestasEvaluacion,
      situaciones: repos.situaciones,
      auditoria: repos.auditoria,
    }),
    adminEmpresa: createAdminEmpresaService({
      empresas: repos.empresas,
      marca: repos.marca,
      auditoria: repos.auditoria,
      ahora: comunes.ahora,
      publicSiteUrl: config.publicSiteUrl,
      ...(config.bytesAleatorios ? { bytesAleatorios: config.bytesAleatorios } : {}),
    }),
  };
}
