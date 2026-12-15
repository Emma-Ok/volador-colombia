/**
 * Pre-registro de una persona en su ficha (0034): el portal le pide empresa, cargo y correo una sola vez y, si algo
 * quedó mal, le dice que avise al responsable SST. Aquí lo corrige. Las asistencias ya registradas no cambian:
 * guardan su propia copia de los datos.
 */
import type { EditarPreregistroPayload, PreregistroPersona } from '@volador/shared';
import { erroresAsistencia } from '../dominio/asistencia.ts';
import { errores } from '../dominio/errores.ts';
import type { AdminSesionActiva, AuditoriaRepository } from '../puertos/admin.ts';
import type { AsistenciaRepository, CambiosFicha, EmpresasOrigenRepository, FichaPersona } from '../puertos/asistencia.ts';
import { json } from './contenidoComun.ts';
import type { SituacionService } from './situacion.ts';

export interface AdminPreregistroServiceDeps {
  readonly asistencias: Pick<AsistenciaRepository, 'findFicha' | 'corregirFicha'>;
  readonly empresasOrigen: Pick<EmpresasOrigenRepository, 'listar'>;
  readonly situacion: Pick<SituacionService, 'exigirActiva'>;
  readonly auditoria: AuditoriaRepository;
}

export interface AdminPreregistroService {
  ver(admin: AdminSesionActiva, personaId: string): Promise<PreregistroPersona>;
  /**
   * 409 si la persona está retirada o si es un contratista con empresa contratista y se intenta cambiar la empresa.
   * Sin cambios reales no escribe ni audita.
   */
  corregir(admin: AdminSesionActiva, personaId: string, cambios: EditarPreregistroPayload): Promise<PreregistroPersona>;
}

async function fichaDe(deps: AdminPreregistroServiceDeps, admin: AdminSesionActiva, personaId: string): Promise<FichaPersona> {
  if (admin.rol !== 'sst') throw erroresAsistencia.soloResponsableSst();
  const ficha = await deps.asistencias.findFicha(personaId);
  if (ficha?.empresaId !== admin.empresaId) throw errores.trabajadorNoEncontrado();
  return ficha;
}

async function aPersona(deps: AdminPreregistroServiceDeps, ficha: FichaPersona): Promise<PreregistroPersona> {
  const { trabajadorId, empresaId, cargo, correo, empresaContratista, empresaOrigenId, empresaOrigenOtro } = ficha;
  const empresas = (await deps.empresasOrigen.listar(empresaId))
    .filter((e) => e.activo || e.id === empresaOrigenId)
    .map(({ id, nombre }) => ({ id, nombre }));
  return { personaId: trabajadorId, cargo, correo, empresaContratista, empresaOrigenId, empresaOrigenOtro, empresas };
}

async function cambioDeEmpresa(
  deps: AdminPreregistroServiceDeps,
  ficha: FichaPersona,
  seleccion: EditarPreregistroPayload['empresa'],
): Promise<CambiosFicha> {
  if (!seleccion) return {};
  if (ficha.empresaContratista !== null) throw erroresAsistencia.empresaDeContratista();
  if ('otro' in seleccion) return seleccion.otro === ficha.empresaOrigenOtro ? {} : { empresaOrigenOtro: seleccion.otro };
  if (seleccion.empresaOrigenId === ficha.empresaOrigenId) return {};
  const elegida = (await deps.empresasOrigen.listar(ficha.empresaId)).find((e) => e.activo && e.id === seleccion.empresaOrigenId);
  if (!elegida) throw erroresAsistencia.empresaNoDisponible();
  return { empresaOrigenId: elegida.id };
}

async function corregir(
  deps: AdminPreregistroServiceDeps,
  ...[admin, personaId, { empresa, cargo, correo }]: Parameters<AdminPreregistroService['corregir']>
): Promise<PreregistroPersona> {
  const antes = await fichaDe(deps, admin, personaId);
  await deps.situacion.exigirActiva(admin, personaId);
  const cambios: CambiosFicha = {
    ...(await cambioDeEmpresa(deps, antes, empresa)),
    ...(cargo === undefined || cargo === antes.cargo ? {} : { cargo }),
    ...(correo === undefined || correo === antes.correo ? {} : { correo }),
  };
  if (Object.keys(cambios).length === 0) return aPersona(deps, antes);
  await deps.asistencias.corregirFicha(personaId, admin.empresaId, cambios);
  const despues = await fichaDe(deps, admin, personaId);
  const cambiaron = [
    ...('empresaOrigenId' in cambios || 'empresaOrigenOtro' in cambios ? (['empresa'] as const) : []),
    ...(['cargo', 'correo'] as const).filter((c) => c in cambios),
  ];
  const solo = (f: FichaPersona) => json(Object.fromEntries(cambiaron.map((c) => [c, f[c]])));
  await deps.auditoria.registrar({
    adminId: admin.adminId,
    empresaId: admin.empresaId,
    accion: 'editar_datos_preregistro',
    entidad: 'trabajadores',
    entidadId: personaId,
    detalle: { antes: solo(antes), despues: solo(despues) },
  });
  return aPersona(deps, despues);
}

export function createAdminPreregistroService(deps: AdminPreregistroServiceDeps): AdminPreregistroService {
  return {
    ver: async (admin, personaId) => aPersona(deps, await fichaDe(deps, admin, personaId)),
    corregir: (...args) => corregir(deps, ...args),
  };
}
