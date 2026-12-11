/**
 * Retirar, reactivar y marcar como prueba a una persona (trabajador o contratista). Solo el rol `sst`; cada acción
 * queda en `audit_log` con antes y después. No se toca nada más: certificados, firmas, intentos y reportes son
 * historial.
 */
import type { SituacionPersona } from '@volador/shared';
import { errores } from '../dominio/errores.ts';
import { fechaBogota } from '../dominio/certificados.ts';
import type { AdminSesionActiva, AuditoriaRepository } from '../puertos/admin.ts';
import type { SesionesRepository } from '../puertos/acceso.ts';
import type { SituacionesRepository } from '../puertos/situacion.ts';
import { json } from './contenidoComun.ts';

export interface SituacionServiceDeps {
  readonly situaciones: SituacionesRepository;
  readonly sesiones: Pick<SesionesRepository, 'deleteDeTrabajador'>;
  readonly auditoria: AuditoriaRepository;
  readonly ahora: () => Date;
}

export interface SituacionService {
  /** 404 si la persona no es de la empresa del admin. */
  de(admin: AdminSesionActiva, trabajadorId: string): Promise<SituacionPersona>;
  /** La ficha de una persona retirada es de solo lectura: 409 `persona_retirada` si lo está. */
  exigirActiva(admin: AdminSesionActiva, trabajadorId: string): Promise<void>;
  /** Cierra además sus sesiones abiertas. Ya retirada → 409 `persona_retirada`. */
  retirar(admin: AdminSesionActiva, trabajadorId: string, motivo: string): Promise<SituacionPersona>;
  /** No estaba retirada → 409 `persona_activa`. */
  reactivar(admin: AdminSesionActiva, trabajadorId: string): Promise<SituacionPersona>;
  /** Idempotente: si ya tenía ese valor no cambia ni audita. */
  marcarPrueba(admin: AdminSesionActiva, trabajadorId: string, esPrueba: boolean): Promise<SituacionPersona>;
}

function contextoSituacion(deps: SituacionServiceDeps) {
  const { situaciones, auditoria } = deps;

  async function de(admin: AdminSesionActiva, trabajadorId: string): Promise<SituacionPersona> {
    const situacion = await situaciones.find(trabajadorId, admin.empresaId);
    if (!situacion) throw errores.trabajadorNoEncontrado();
    return situacion;
  }

  /** El intento del rol `consulta` también queda en la auditoría. */
  async function exigirSst(admin: AdminSesionActiva, accion: string, trabajadorId: string): Promise<void> {
    if (admin.rol === 'sst') return;
    await auditoria.registrar({
      adminId: admin.adminId,
      empresaId: admin.empresaId,
      accion: 'situacion_denegada',
      entidad: 'trabajador',
      entidadId: trabajadorId,
      detalle: { accion, rol: admin.rol },
    });
    throw errores.soloSstSituacion();
  }

  async function auditarCambio(
    admin: AdminSesionActiva,
    trabajadorId: string,
    cambio: { readonly accion: string; readonly antes: SituacionPersona; readonly despues: SituacionPersona },
  ): Promise<void> {
    await auditoria.registrar({
      adminId: admin.adminId,
      empresaId: admin.empresaId,
      accion: cambio.accion,
      entidad: 'trabajador',
      entidadId: trabajadorId,
      detalle: { antes: json(cambio.antes), despues: json(cambio.despues) },
    });
  }

  return { ...deps, de, exigirSst, auditarCambio };
}

type ContextoSituacion = ReturnType<typeof contextoSituacion>;

async function retirar(ctx: ContextoSituacion, ...[admin, id, motivo]: Parameters<SituacionService['retirar']>): Promise<SituacionPersona> {
  await ctx.exigirSst(admin, 'retirar', id);
  const antes = await ctx.de(admin, id);
  const retiro = { fecha: fechaBogota(ctx.ahora()), motivo, adminId: admin.adminId };
  if (!(await ctx.situaciones.retirar(id, admin.empresaId, retiro))) throw errores.personaRetirada();
  const despues = await ctx.de(admin, id);
  await ctx.auditarCambio(admin, id, { accion: 'retirar_persona', antes, despues });
  // La sesión abierta ya no sirve (`findActivaPorHash` exige que esté activa): aquí solo se limpian sus filas.
  await ctx.sesiones.deleteDeTrabajador(id);
  return despues;
}

async function reactivar(ctx: ContextoSituacion, ...[admin, id]: Parameters<SituacionService['reactivar']>): Promise<SituacionPersona> {
  await ctx.exigirSst(admin, 'reactivar', id);
  const antes = await ctx.de(admin, id);
  if (!(await ctx.situaciones.reactivar(id, admin.empresaId))) throw errores.personaActiva();
  const despues = await ctx.de(admin, id);
  await ctx.auditarCambio(admin, id, { accion: 'reactivar_persona', antes, despues });
  return despues;
}

async function marcarPrueba(
  ctx: ContextoSituacion,
  ...[admin, id, esPrueba]: Parameters<SituacionService['marcarPrueba']>
): Promise<SituacionPersona> {
  await ctx.exigirSst(admin, 'marcar_prueba', id);
  const antes = await ctx.de(admin, id);
  if (!(await ctx.situaciones.marcarPrueba(id, admin.empresaId, esPrueba))) return antes;
  const despues = await ctx.de(admin, id);
  await ctx.auditarCambio(admin, id, { accion: 'marcar_prueba', antes, despues });
  return despues;
}

export function createSituacionService(deps: SituacionServiceDeps): SituacionService {
  const ctx = contextoSituacion(deps);
  return {
    de: ctx.de,
    async exigirActiva(admin, trabajadorId) {
      if ((await ctx.de(admin, trabajadorId)).situacion === 'retirado') throw errores.personaRetirada();
    },
    retirar: (...args) => retirar(ctx, ...args),
    reactivar: (...args) => reactivar(ctx, ...args),
    marcarPrueba: (...args) => marcarPrueba(ctx, ...args),
  };
}
