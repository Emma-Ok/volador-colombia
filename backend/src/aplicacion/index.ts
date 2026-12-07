import type { StreamCliente } from '../adaptadores/stream/cloudflareStream.ts';
import type { Repositories } from '../puertos/index.ts';
import { createAdminAuthService, type AdminAuthService } from '../services/adminAuthService.ts';
import { createAdminContratistasService, type AdminContratistasService } from '../services/adminContratistasService.ts';
import { createAdminService, type AdminService } from '../services/adminService.ts';
import { correoDeshabilitado, type CorreoService } from '../services/correoService.ts';
import { createContenidoProgramasService, type ContenidoProgramasService } from '../services/contenidoProgramasService.ts';
import { createContenidoService, type ContenidoService } from '../services/contenidoService.ts';
import { createAuthService, type AuthService } from '../services/authService.ts';
import { createCertificadoService, type CertificadoService } from '../services/certificadoService.ts';
import { createContratistasService, type ContratistasService } from '../services/contratistasService.ts';
import { createCursosService, type CursosService, type VideoProveedor } from '../services/cursosService.ts';
import { aleatorioSeguro, createEvaluacionService, type EvaluacionService } from '../services/evaluacionService.ts';
import {
  createFormatosService,
  crearNotificadorCorreo,
  type FormatosService,
  type NotificadorFormatos,
} from '../services/formatosService.ts';
import { createPeligrosService, type PeligrosService } from '../services/peligrosService.ts';
import { createProgramaService, type ProgramaService } from '../services/programaService.ts';
import { createProgresoService, type ProgresoService } from '../services/progresoService.ts';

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
  readonly adminContratistas: AdminContratistasService;
  /** Gestor de contenido del panel (evaluaciones, videos y programas versionados). */
  readonly contenido: ContenidoService;
  /** Editor de programas (borrador por audiencia) y textos de ayuda de los formatos. */
  readonly contenidoProgramas: ContenidoProgramasService;
  /** El panel muestra "Correo pendiente de configurar" si está deshabilitado. */
  readonly correo: CorreoService;
}

export interface ServicesConfig {
  /** URL pública del portal (QR de verificación del certificado). */
  readonly publicSiteUrl: string;
  /**
   * Clave del HMAC de la cédula en `login_eventos` (límite de fallos por cédula sin guardarla). En el Worker, la
   * service role: secreta y ya configurada en cada ambiente (si rota, los contadores de 15 min empiezan de cero).
   */
  readonly claveHmacLogin: string;
  /** Descarga de imágenes del certificado (logo y firmas). */
  readonly cargarImagen: (url: string) => Promise<Uint8Array | null>;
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
  readonly ahora?: () => Date;
  readonly aleatorio?: () => number;
  readonly bytesAleatorios?: (n: number) => Uint8Array;
}

/** Composición de servicios sobre cualquier implementación de los repositorios (Supabase o dobles de prueba). */
export function createServices(repos: Repositories, config: ServicesConfig): Services {
  const ahora = config.ahora ?? (() => new Date());
  const aleatorio = config.aleatorio ?? aleatorioSeguro;
  const correo = config.correo ?? correoDeshabilitado;
  const certificado = createCertificadoService({
    empresas: repos.empresas,
    trabajadores: repos.trabajadores,
    certificados: repos.certificados,
    archivos: repos.archivos,
    ahora,
    publicSiteUrl: config.publicSiteUrl,
    cargarImagen: config.cargarImagen,
    ...(config.bytesAleatorios ? { bytesAleatorios: config.bytesAleatorios } : {}),
  });
  const programa = createProgramaService({
    programas: repos.programas,
    progreso: repos.progreso,
    evaluacion: repos.evaluacion,
    peligros: repos.peligros,
    formatos: repos.formatos,
    contratistas: repos.contratistas,
    certificados: repos.certificados,
    certificado,
    ahora,
  });
  const progreso = createProgresoService({ cursos: repos.cursos, progreso: repos.progreso, programa, ahora });
  return {
    auth: createAuthService({
      empresas: repos.empresas,
      trabajadores: repos.trabajadores,
      sesiones: repos.sesiones,
      loginEventos: repos.loginEventos,
      claveHmacLogin: config.claveHmacLogin,
      ahora,
    }),
    cursos: createCursosService({ cursos: repos.cursos, progreso, programa, videoContratistas: config.videoContratistas, streamCustomerCode: config.streamCustomerCode }),
    progreso,
    evaluacion: createEvaluacionService({
      cursos: repos.cursos,
      progreso: repos.progreso,
      evaluacion: repos.evaluacion,
      programa,
      ahora,
      aleatorio,
    }),
    certificado,
    peligros: createPeligrosService({
      cursos: repos.cursos,
      evaluacion: repos.evaluacion,
      peligros: repos.peligros,
      programa,
    }),
    programa,
    contratistas: createContratistasService({
      contratistas: repos.contratistas,
      programa,
      ahora,
      ...(config.bytesAleatorios ? { bytesAleatorios: config.bytesAleatorios } : {}),
    }),
    formatos: createFormatosService({
      formatos: repos.formatos,
      trabajadores: repos.trabajadores,
      empresas: repos.empresas,
      empresasContratistas: repos.empresasContratistas,
      programa,
      notificador: config.notificador ?? crearNotificadorCorreo(false),
      claveHmac: config.claveHmacLogin,
      ahora,
      ...(config.bytesAleatorios ? { bytesAleatorios: config.bytesAleatorios } : {}),
    }),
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
      programas: repos.programas,
      programa,
      formatos: repos.formatos,
      empresasContratistas: repos.empresasContratistas,
      ahora,
      publicSiteUrl: config.publicSiteUrl,
      claveEnlaces: config.claveHmacLogin,
    }),
    contenidoProgramas: createContenidoProgramasService({
      programas: repos.programas,
      contenido: repos.contenido,
      cursos: repos.cursos,
      evaluacion: repos.evaluacion,
      videos: repos.videos,
      formatos: repos.formatos,
      auditoria: repos.auditoria,
    }),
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
    adminContratistas: createAdminContratistasService({
      trabajadores: repos.trabajadores,
      contratistas: repos.contratistas,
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
  };
}
