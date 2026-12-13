/**
 * Plazo para completar la capacitación (0033). Configurar, aplicar a las pendientes sin fecha y ampliar: solo rol `sst`
 * (403), con `audit_log`. La fecha se fija al inscribir (en la base) y cambiar la configuración no mueve las fijadas.
 * Nadie queda bloqueado: terminar después del plazo está permitido.
 */
import {
  PLAZO_CAPACITACION_POR_DEFECTO,
  calcularFechaLimite,
  diaBogota,
  isoDeFecha,
  plazoPersona,
  type ConfigPlazoCapacitacion,
  type PlazoCapacitacionEmpresa,
  type PlazoPersona,
  type AplicarPlazoResultado,
  type ResumenPlazos,
  type SesionTrabajador,
} from '@volador/shared';
import { ErrorConflicto, ErrorSinPermiso, ErrorValidacion, errores } from '../dominio/errores.ts';
import type { AdminSesionActiva, AuditoriaRepository } from '../puertos/admin.ts';
import type { PlazoCapacitacionRepository } from '../puertos/plazoCapacitacion.ts';
import type { SituacionesRepository } from '../puertos/situacion.ts';
import type { SituacionService } from './situacion.ts';
import { json } from './contenidoComun.ts';

export const erroresPlazoCapacitacion = {
  soloResponsableSst: () =>
    new ErrorSinPermiso(
      'solo_responsable_sst',
      'Tu rol es de consulta: solo el responsable SST puede cambiar el plazo de la capacitación.',
    ),
  sinPlazoConfigurado: () => new ErrorConflicto('sin_plazo_configurado', 'Primero define cuántos días hay para completar la capacitación.'),
  fechaNoPosterior: () => new ErrorValidacion('fecha_limite_invalida', 'La fecha nueva debe ser posterior a hoy.'),
  sinInscripcion: () =>
    new ErrorConflicto('sin_inscripcion', 'Esta persona aún no ha entrado a su capacitación: no tiene plazo que ampliar.'),
};

export interface PlazoCapacitacionService {
  obtener(admin: AdminSesionActiva): Promise<PlazoCapacitacionEmpresa>;
  guardar(admin: AdminSesionActiva, config: ConfigPlazoCapacitacion): Promise<PlazoCapacitacionEmpresa>;
  /** Fija hoy + días a las pendientes sin fecha. 409 si no hay plazo configurado. */
  aplicarPendientes(admin: AdminSesionActiva): Promise<AplicarPlazoResultado>;
  /** Cualquier admin; 404 si la persona no es de su empresa. */
  dePersona(admin: AdminSesionActiva, trabajadorId: string): Promise<PlazoPersona>;
  /** Fecha nueva posterior a hoy (Bogotá); la persona debe estar activa e inscrita. */
  ampliar(admin: AdminSesionActiva, trabajadorId: string, fechaLimite: string): Promise<PlazoPersona>;
  /** Tarjetas del resumen (cualquier admin). */
  resumen(admin: AdminSesionActiva): Promise<ResumenPlazos>;
  /** El plazo de la persona de la sesión (banner del portal). */
  deSesion(sesion: SesionTrabajador): Promise<PlazoPersona>;
}

export interface PlazoCapacitacionDeps {
  readonly plazoCapacitacion: PlazoCapacitacionRepository;
  readonly situaciones: Pick<SituacionesRepository, 'find'>;
  readonly situacion: Pick<SituacionService, 'exigirActiva'>;
  readonly auditoria: AuditoriaRepository;
  readonly ahora: () => Date;
}

const SIN_PLAZO: PlazoPersona = { fechaLimite: null, diasRestantes: null, estado: 'sin_plazo' };

function exigirSst(admin: AdminSesionActiva): void {
  if (admin.rol !== 'sst') throw erroresPlazoCapacitacion.soloResponsableSst();
}

async function configDe(deps: PlazoCapacitacionDeps, empresaId: string) {
  const guardada = await deps.plazoCapacitacion.findConfig(empresaId);
  const { diasParaCompletar, avisoDiasAntes } = guardada ?? PLAZO_CAPACITACION_POR_DEFECTO;
  return { config: { diasParaCompletar, avisoDiasAntes } as ConfigPlazoCapacitacion, actualizadoEn: guardada?.actualizadoEn ?? null };
}

async function plazoDe(deps: PlazoCapacitacionDeps, empresaId: string, trabajadorId: string): Promise<PlazoPersona> {
  const ahora = deps.ahora();
  const [inscripcion, { config }] = await Promise.all([
    deps.plazoCapacitacion.dePersona(empresaId, trabajadorId, diaBogota(ahora)),
    configDe(deps, empresaId),
  ]);
  if (!inscripcion) return SIN_PLAZO;
  return plazoPersona(inscripcion.fechaLimite, inscripcion.completado, ahora, config.avisoDiasAntes);
}

async function obtener(deps: PlazoCapacitacionDeps, admin: AdminSesionActiva): Promise<PlazoCapacitacionEmpresa> {
  exigirSst(admin);
  const [{ config, actualizadoEn }, pendientesSinFecha] = await Promise.all([
    configDe(deps, admin.empresaId),
    deps.plazoCapacitacion.contarPendientesSinFecha(admin.empresaId),
  ]);
  return { ...config, pendientesSinFecha, actualizadoEn };
}

async function guardar(deps: PlazoCapacitacionDeps, admin: AdminSesionActiva, despues: ConfigPlazoCapacitacion) {
  exigirSst(admin);
  const { config: antes } = await configDe(deps, admin.empresaId);
  const nueva = { diasParaCompletar: despues.diasParaCompletar, avisoDiasAntes: despues.avisoDiasAntes };
  if (json(antes) !== json(nueva)) {
    await deps.plazoCapacitacion.guardarConfig(admin.empresaId, nueva, admin.adminId, deps.ahora().toISOString());
    await deps.auditoria.registrar({
      adminId: admin.adminId,
      empresaId: admin.empresaId,
      accion: 'plazo_capacitacion_actualizado',
      entidad: 'empresa_ajustes',
      entidadId: admin.empresaId,
      detalle: { antes: json(antes), despues: json(nueva) },
    });
  }
  return obtener(deps, admin);
}

async function aplicarPendientes(deps: PlazoCapacitacionDeps, admin: AdminSesionActiva): Promise<AplicarPlazoResultado> {
  exigirSst(admin);
  const { config } = await configDe(deps, admin.empresaId);
  const fecha = calcularFechaLimite(deps.ahora(), config.diasParaCompletar);
  if (!fecha) throw erroresPlazoCapacitacion.sinPlazoConfigurado();
  const fechaLimite = isoDeFecha(fecha);
  const personas = await deps.plazoCapacitacion.aplicarPendientes(admin.empresaId, fechaLimite);
  await deps.auditoria.registrar({
    adminId: admin.adminId,
    empresaId: admin.empresaId,
    accion: 'aplicar_plazo_pendientes',
    entidad: 'empresa_ajustes',
    entidadId: admin.empresaId,
    detalle: { personas, dias: config.diasParaCompletar, fechaLimite },
  });
  return { personas, fechaLimite };
}

async function ampliar(deps: PlazoCapacitacionDeps, admin: AdminSesionActiva, trabajadorId: string, fechaLimite: string) {
  exigirSst(admin);
  await deps.situacion.exigirActiva(admin, trabajadorId);
  const hoy = diaBogota(deps.ahora());
  if (fechaLimite <= hoy) throw erroresPlazoCapacitacion.fechaNoPosterior();
  const inscripcion = await deps.plazoCapacitacion.dePersona(admin.empresaId, trabajadorId, hoy);
  if (!inscripcion) throw erroresPlazoCapacitacion.sinInscripcion();
  if (!(await deps.plazoCapacitacion.ampliar(trabajadorId, inscripcion, fechaLimite))) throw erroresPlazoCapacitacion.sinInscripcion();
  await deps.auditoria.registrar({
    adminId: admin.adminId,
    empresaId: admin.empresaId,
    accion: 'ampliar_plazo',
    entidad: 'persona',
    entidadId: trabajadorId,
    detalle: { antes: json({ fechaLimite: inscripcion.fechaLimite }), despues: json({ fechaLimite }) },
  });
  return plazoDe(deps, admin.empresaId, trabajadorId);
}

export function createPlazoCapacitacionService(deps: PlazoCapacitacionDeps): PlazoCapacitacionService {
  return {
    obtener: (admin) => obtener(deps, admin),
    guardar: (admin, config) => guardar(deps, admin, config),
    aplicarPendientes: (admin) => aplicarPendientes(deps, admin),
    async dePersona(admin, trabajadorId) {
      if (!(await deps.situaciones.find(trabajadorId, admin.empresaId))) throw errores.trabajadorNoEncontrado();
      return plazoDe(deps, admin.empresaId, trabajadorId);
    },
    ampliar: (admin, trabajadorId, fechaLimite) => ampliar(deps, admin, trabajadorId, fechaLimite),
    resumen: (admin) => deps.plazoCapacitacion.resumen(admin.empresaId),
    deSesion: (sesion) => plazoDe(deps, sesion.empresaId, sesion.trabajadorId),
  };
}
