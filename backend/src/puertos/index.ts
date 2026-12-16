import type { EmpresasRepository, TrabajadoresRepository, SesionesRepository, LoginEventosRepository } from './acceso.ts';
import type { SituacionesRepository } from './situacion.ts';
import type { RespuestasEvaluacionRepository } from './respuestasEvaluacion.ts';
import type { CursosRepository, ProgresoRepository } from './cursos.ts';
import type { EvaluacionRepository } from './evaluacion.ts';
import type { CertificadosRepository, ArchivosRepository } from './certificados.ts';
import type { PeligrosRepository } from './peligros.ts';
import type { ProgramasRepository } from './programa.ts';
import type { VideosRepository, ContenidoRepository } from './contenido.ts';
import type { FormatosRepository } from './formatos.ts';
import type { EmpresasContratistasRepository, ContratistasRepository } from './contratistas.ts';
import type { NotificacionesRepository } from './notificaciones.ts';
import type { ReportesRepository } from './reportes.ts';
import type { AsistenciaRepository, EmpresasOrigenRepository } from './asistencia.ts';
import type { MarcaRepository } from './marca.ts';
import type { PlazosRepository } from './plazos.ts';
import type { PlazoCapacitacionRepository } from './plazoCapacitacion.ts';
import type { AvisosRepository } from './avisos.ts';
import type { TareasRepository } from './tareas.ts';
import type { VacunasRepository } from './vacunas.ts';
import type {
  AdminsRepository,
  AdminSesionesRepository,
  OtpEventosRepository,
  CodigoCorreoRepository,
  EnlacesAdminRepository,
  AuditoriaRepository,
  ConsultasAdminRepository,
} from './admin.ts';

/**
 * Contratos de acceso a datos. Los servicios dependen SOLO de estas interfaces: la implementación con Supabase
 * vive en `*.supabase.ts` y las pruebas usan dobles en memoria.
 */

export interface Repositories {
  readonly empresas: EmpresasRepository;
  readonly trabajadores: TrabajadoresRepository;
  /** Activa, retirada o de prueba (0031). */
  readonly situaciones: SituacionesRepository;
  readonly sesiones: SesionesRepository;
  readonly cursos: CursosRepository;
  readonly progreso: ProgresoRepository;
  readonly evaluacion: EvaluacionRepository;
  /** Plazo para completar la capacitación (0033). */
  readonly plazoCapacitacion: PlazoCapacitacionRepository;
  /** Historial de respuestas por persona para el panel (solo lectura). */
  readonly respuestasEvaluacion: RespuestasEvaluacionRepository;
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
  readonly contenido: ContenidoRepository;
  readonly videos: VideosRepository;
  readonly formatos: FormatosRepository;
  readonly empresasContratistas: EmpresasContratistasRepository;
  readonly contratistas: ContratistasRepository;
  /** Notificaciones del panel (0028): reglas por evento y bandeja de cada admin. */
  readonly notificaciones: NotificacionesRepository;
  /** Reportes de actos y condiciones inseguras (0029): categorías, canal, reportes, historial y fotos. */
  readonly reportes: ReportesRepository;
  /** Registro de asistencia por módulo y catálogo de empresas de origen (0034). */
  readonly asistencias: AsistenciaRepository;
  readonly empresasOrigen: EmpresasOrigenRepository;
  /** Logo, firmas y cargos de los firmantes (0030). */
  readonly marca: MarcaRepository;
  /** Recordatorios, vigencia del certificado y reinducción (0032). */
  readonly plazos: PlazosRepository;
  /** Bandeja del trabajador y del contratista (0032). */
  readonly avisos: AvisosRepository;
  /** Tarea diaria del cron (0032). */
  readonly tareas: TareasRepository;
  /** Esquema de vacunación y revisión de cada dosis (0037). */
  readonly vacunas: VacunasRepository;
}
