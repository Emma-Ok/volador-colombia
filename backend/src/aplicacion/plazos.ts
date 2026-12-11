/**
 * Recordatorios, vigencia del certificado y reinducción (`/admin/configuracion/plazos`), solo rol `sst`. Los días sin
 * avance se guardan en la regla `inscripcion_estancada` (la misma que edita la página de notificaciones); lo demás, en
 * `empresa_ajustes`. Cada escritura deja su antes y después en `audit_log`.
 */
import { PLAZOS_POR_DEFECTO, diasEstancada, type Plazos, type PlazosEmpresa } from '@volador/shared';
import { ErrorSinPermiso, errores } from '../dominio/errores.ts';
import type { AdminSesionActiva, AuditoriaRepository } from '../puertos/admin.ts';
import type { NotificacionesRepository, ReglaRegistro } from '../puertos/notificaciones.ts';
import type { AjustesPlazos, PlazosRepository } from '../puertos/plazos.ts';
import { json } from './contenidoComun.ts';

export const erroresPlazos = {
  soloResponsableSst: () =>
    new ErrorSinPermiso('solo_responsable_sst', 'Tu rol es de consulta: solo el responsable SST puede configurar los plazos.'),
};

export interface PlazosService {
  obtener(admin: AdminSesionActiva): Promise<PlazosEmpresa>;
  guardar(admin: AdminSesionActiva, plazos: Plazos): Promise<PlazosEmpresa>;
}

export interface PlazosServiceDeps {
  readonly plazos: PlazosRepository;
  readonly notificaciones: Pick<NotificacionesRepository, 'findRegla' | 'asegurarReglas' | 'actualizarRegla'>;
  readonly auditoria: AuditoriaRepository;
  readonly ahora: () => Date;
}

const EVENTO = 'inscripcion_estancada';

async function reglaDe({ notificaciones }: PlazosServiceDeps, empresaId: string): Promise<ReglaRegistro> {
  const existente = await notificaciones.findRegla(empresaId, EVENTO);
  if (existente) return existente;
  await notificaciones.asegurarReglas(empresaId);
  const creada = await notificaciones.findRegla(empresaId, EVENTO);
  if (!creada) throw errores.baseDeDatos();
  return creada;
}

/** Lo guardado y la regla de la que salen los días sin avance. */
async function leer(deps: PlazosServiceDeps, admin: AdminSesionActiva) {
  if (admin.rol !== 'sst') throw erroresPlazos.soloResponsableSst();
  const [regla, guardados] = await Promise.all([reglaDe(deps, admin.empresaId), deps.plazos.find(admin.empresaId)]);
  const { repetirCadaDias, vigenciaMeses, avisoVencimientoDias, refirmarFormatos } = guardados ?? PLAZOS_POR_DEFECTO;
  const ajustes: AjustesPlazos = { repetirCadaDias, vigenciaMeses, avisoVencimientoDias, refirmarFormatos };
  return { regla, ajustes, actualizadoEn: guardados?.actualizadoEn ?? null };
}

async function obtener(deps: PlazosServiceDeps, admin: AdminSesionActiva): Promise<PlazosEmpresa> {
  const { regla, ajustes, actualizadoEn } = await leer(deps, admin);
  return { diasSinAvance: diasEstancada(regla.parametros), ...ajustes, actualizadoEn };
}

async function guardarDias(deps: PlazosServiceDeps, admin: AdminSesionActiva, regla: ReglaRegistro, dias: number): Promise<void> {
  const antes = diasEstancada(regla.parametros);
  if (antes === dias) return;
  const despues = await deps.notificaciones.actualizarRegla(
    admin.empresaId,
    EVENTO,
    { ...regla, parametros: { ...regla.parametros, dias } },
    deps.ahora().toISOString(),
  );
  if (!despues) throw errores.baseDeDatos();
  await deps.auditoria.registrar({
    adminId: admin.adminId,
    empresaId: admin.empresaId,
    accion: 'notificacion_regla_actualizada',
    entidad: 'notificacion_regla',
    entidadId: regla.id,
    detalle: { evento: EVENTO, antes: json({ dias: antes }), despues: json({ dias }) },
  });
}

async function guardarAjustes(deps: PlazosServiceDeps, admin: AdminSesionActiva, antes: AjustesPlazos, despues: AjustesPlazos) {
  if (json(antes) === json(despues)) return;
  await deps.plazos.guardar(admin.empresaId, despues, admin.adminId, deps.ahora().toISOString());
  await deps.auditoria.registrar({
    adminId: admin.adminId,
    empresaId: admin.empresaId,
    accion: 'plazos_actualizados',
    entidad: 'empresa_ajustes',
    entidadId: admin.empresaId,
    detalle: { antes: json(antes), despues: json(despues) },
  });
}

export function createPlazosService(deps: PlazosServiceDeps): PlazosService {
  return {
    obtener: (admin) => obtener(deps, admin),
    async guardar(admin, { diasSinAvance, repetirCadaDias, vigenciaMeses, avisoVencimientoDias, refirmarFormatos }) {
      const { regla, ajustes } = await leer(deps, admin);
      await guardarDias(deps, admin, regla, diasSinAvance);
      await guardarAjustes(deps, admin, ajustes, { repetirCadaDias, vigenciaMeses, avisoVencimientoDias, refirmarFormatos });
      return obtener(deps, admin);
    },
  };
}
