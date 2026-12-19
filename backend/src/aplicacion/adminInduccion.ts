/**
 * Panel de la inducción de trabajadores y contratistas (0041): indicador aparte, sección de la ficha y respuestas de
 * peligros (texto solo `sst`, cada apertura o exportación a `audit_log`). No toca los casos de uso de v3 ni de
 * contratistas.
 */
import type { InduccionPeligros, InduccionPersona, ResumenInduccion } from '@volador/shared';
import { errores } from '../dominio/errores.ts';
import { csvPeligros } from '../dominio/admin.ts';
import type { AdminSesionActiva, AuditoriaRepository, ConsultasAdminRepository, EntradaAuditoria } from '../puertos/admin.ts';
import type { TrabajadoresRepository } from '../puertos/acceso.ts';
import type { EvaluacionRepository, Intento } from '../puertos/evaluacion.ts';
import type { IdentificacionGuardada, PeligrosRepository } from '../puertos/peligros.ts';
import type { ProgramasRepository } from '../puertos/programa.ts';
import { actividadesEnOrden } from '../dominio/programa.ts';
import { fechaBogota } from '../dominio/certificados.ts';
import type { ProgramaService } from './programa.ts';
import type { ArchivoCsv } from './admin.ts';

export interface AdminInduccionDeps {
  readonly programas: Pick<ProgramasRepository, 'findActivoDeEmpresa' | 'findInscripcion'>;
  readonly programa: Pick<ProgramaService, 'consultar'>;
  readonly trabajadores: Pick<TrabajadoresRepository, 'findDeEmpresa'>;
  readonly peligros: Pick<PeligrosRepository, 'findIdentificacion' | 'listIdentificaciones'>;
  readonly evaluacion: Pick<EvaluacionRepository, 'listIntentos'>;
  readonly consultas: Pick<ConsultasAdminRepository, 'resumenInduccion'>;
  readonly auditoria: AuditoriaRepository;
  readonly ahora: () => Date;
}

export interface AdminInduccionService {
  /** `incluirPrueba` (interruptor del panel) solo cuenta para el rol `sst`. */
  resumen(admin: AdminSesionActiva, incluirPrueba?: boolean): Promise<ResumenInduccion>;
  /** Sección de la ficha: estado por paso, intentos, si hay respuestas de peligros y el certificado IND-. */
  persona(admin: AdminSesionActiva, trabajadorId: string): Promise<InduccionPersona>;
  /** Texto de las respuestas abiertas: solo `sst` (403 `solo_responsable_sst`); queda en `audit_log`. */
  peligros(admin: AdminSesionActiva, trabajadorId: string): Promise<InduccionPeligros>;
  /** CSV de las respuestas abiertas de la inducción (solo `sst`; `audit_log` `exportar_identificacion_peligros`). */
  exportarPeligros(admin: AdminSesionActiva): Promise<ArchivoCsv>;
}

const SIN_ASIGNAR: InduccionPersona = {
  programa: null,
  estado: 'sin_asignar',
  pasos: [],
  intentos: [],
  peligrosEnviados: false,
  peligrosFecha: null,
  certificado: null,
};

type Calculo = NonNullable<Awaited<ReturnType<ProgramaService['consultar']>>>;

function estadoDe(calculo: Calculo, hayPasos: boolean): InduccionPersona['estado'] {
  if (calculo.certificado && !calculo.certificado.revocado) return 'completada';
  return hayPasos ? 'en_curso' : 'pendiente';
}

/** Sección de la ficha de una persona ya inscrita: pasos del módulo, intentos cerrados, peligros y certificado IND-. */
function armarPersona(calculo: Calculo, intentos: readonly Intento[], identificacion: IdentificacionGuardada | null): InduccionPersona {
  const modulo = calculo.actividades.find((a) => a.tipo === 'modulo');
  const pasos = calculo.estados.find((e) => e.actividadId === modulo?.id)?.pasos ?? [];
  const enviada = identificacion?.respuestas != null;
  const { certificado } = calculo;
  return {
    programa: calculo.programa.nombre,
    estado: estadoDe(
      calculo,
      pasos.some((p) => p.estado !== 'pendiente'),
    ),
    pasos: pasos.map(({ paso, estado, completadaAt }) => ({ paso, estado, completadaAt })),
    intentos: intentos
      .filter((i) => i.finalizadoAt !== null && !i.archivado)
      .map((i) => ({ finalizadoAt: i.finalizadoAt, puntaje: i.puntaje, total: i.total, aprobado: i.aprobado })),
    peligrosEnviados: enviada,
    peligrosFecha: enviada ? (identificacion?.createdAt ?? null) : null,
    certificado: certificado && {
      codigo: certificado.codigo,
      fecha: certificado.datos.fecha,
      venceEl: certificado.venceEl,
      puntaje: certificado.datos.puntaje,
      total: certificado.datos.total,
      revocado: certificado.revocado,
    },
  };
}

export function createAdminInduccionService(deps: AdminInduccionDeps): AdminInduccionService {
  const { programas, programa, trabajadores, peligros, evaluacion, consultas, auditoria, ahora } = deps;

  const auditar = (admin: AdminSesionActiva, entrada: Omit<EntradaAuditoria, 'adminId' | 'empresaId'>) =>
    auditoria.registrar({ adminId: admin.adminId, empresaId: admin.empresaId, ...entrada });

  function exigirSst(admin: AdminSesionActiva): void {
    if (admin.rol !== 'sst') throw errores.soloSstPeligros();
  }

  async function trabajadorDe(admin: AdminSesionActiva, id: string) {
    const t = await trabajadores.findDeEmpresa(id, admin.empresaId);
    if (!t) throw errores.trabajadorNoEncontrado();
    return t;
  }

  /** Curso del módulo del programa de la inducción (el de la evaluación y los peligros). */
  const cursoDeModulo = (calculo: NonNullable<Awaited<ReturnType<typeof programa.consultar>>>): string | null =>
    calculo.actividades.find((a) => a.tipo === 'modulo')?.cursoId ?? null;

  return {
    async resumen(admin, incluirPrueba = false) {
      const publicada = await programas.findActivoDeEmpresa(admin.empresaId, 'induccion');
      return {
        publicada: publicada !== null,
        ...(await consultas.resumenInduccion(admin.empresaId, admin.rol === 'sst' && incluirPrueba)),
      };
    },

    async persona(admin, trabajadorId) {
      const t = await trabajadorDe(admin, trabajadorId);
      const [inscripcion, calculo] = await Promise.all([
        programas.findInscripcion(t.id, 'induccion'),
        programa.consultar({ trabajadorId: t.id, empresaId: t.empresaId, audiencia: 'induccion' }),
      ]);
      if (!calculo || !inscripcion) return { ...SIN_ASIGNAR, programa: calculo?.programa.nombre ?? null };
      const cursoId = cursoDeModulo(calculo);
      const [intentos, identificacion] = cursoId
        ? await Promise.all([evaluacion.listIntentos(t.id, cursoId), peligros.findIdentificacion(t.id, cursoId)])
        : [[], null];
      return armarPersona(calculo, intentos, identificacion);
    },

    async peligros(admin, trabajadorId) {
      exigirSst(admin);
      const t = await trabajadorDe(admin, trabajadorId);
      const calculo = await programa.consultar({ trabajadorId: t.id, empresaId: t.empresaId, audiencia: 'induccion' });
      const cursoId = calculo && cursoDeModulo(calculo);
      const identificacion = cursoId ? await peligros.findIdentificacion(t.id, cursoId) : null;
      if (!identificacion?.respuestas) throw errores.peligrosNoRegistrados();
      await auditar(admin, {
        accion: 'ver_identificacion_peligros',
        entidad: 'trabajador',
        entidadId: t.id,
        detalle: { programa: 'induccion' },
      });
      return { fecha: identificacion.createdAt, datosPersona: identificacion.datosPersona, respuestas: { ...identificacion.respuestas } };
    },

    async exportarPeligros(admin) {
      exigirSst(admin);
      const publicada = await programas.findActivoDeEmpresa(admin.empresaId, 'induccion');
      const modulo = publicada && actividadesEnOrden(publicada).find((a) => a.tipo === 'modulo');
      const cursoId = modulo?.cursoId;
      const filas = cursoId ? await peligros.listIdentificaciones(admin.empresaId, cursoId) : [];
      await auditar(admin, {
        accion: 'exportar_identificacion_peligros',
        entidad: 'exportacion',
        entidadId: null,
        detalle: { programa: 'induccion', filas: filas.length },
      });
      return {
        contenido: csvPeligros(filas),
        nombreArchivo: `peligros-induccion-${admin.codigoEmpresa.toLowerCase()}-${fechaBogota(ahora())}.csv`,
      };
    },
  };
}
