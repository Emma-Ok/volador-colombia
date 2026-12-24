/**
 * Vacunas del contratista por dosis (0037): lectura con el estado calculado, configuración del esquema (solo `sst`) y
 * avisos de las dosis atrasadas (tarea diaria).
 */
import type { ConfigVacunas, ReglaRequisito } from '@volador/shared';
import { fechaBogota } from '../dominio/certificados.ts';
import { esVacuna } from '../dominio/contratistas.ts';
import { ErrorSinPermiso } from '../dominio/errores.ts';
import { actividadesEnOrden, reglasDeDocumentos } from '../dominio/programa.ts';
import {
  CONFIG_VACUNAS_POR_DEFECTO,
  avisoAtrasada,
  calcularRequisitos,
  dosisAtrasadas,
  type RequisitosCalculados,
} from '../dominio/vacunas.ts';
import type { AdminSesionActiva } from '../puertos/admin.ts';
import type { AvisosRepository } from '../puertos/avisos.ts';
import type { ContratistasRepository, RequisitoRegistro } from '../puertos/contratistas.ts';
import type { ProgramasRepository } from '../puertos/programa.ts';
import type { VacunasRepository } from '../puertos/vacunas.ts';
import { json } from './contenidoComun.ts';
import type { ProgramaService } from './programa.ts';

export interface LecturaVacunas {
  readonly vacunas: Pick<VacunasRepository, 'config' | 'listDosis'>;
  readonly ahora: () => Date;
}

/** Requisitos de una persona con el estado de cada vacuna calculado a partir de sus dosis. */
export async function requisitosCalculados(
  { vacunas, ahora }: LecturaVacunas,
  persona: { readonly empresaId: string; readonly trabajadorId: string },
  reglas: readonly ReglaRequisito[],
  /** Ya leídos o aún en camino (se esperan junto con las vacunas). */
  registros: readonly RequisitoRegistro[] | Promise<readonly RequisitoRegistro[]>,
): Promise<RequisitosCalculados> {
  const conVacunas = reglas.some((r) => esVacuna(r.requisito));
  const [leidos, config, dosis] = await Promise.all([
    registros,
    conVacunas ? vacunas.config(persona.empresaId) : CONFIG_VACUNAS_POR_DEFECTO,
    conVacunas ? vacunas.listDosis(persona.trabajadorId) : [],
  ]);
  return calcularRequisitos(reglas, leidos, dosis, config, ahora());
}

const soloSst = () =>
  new ErrorSinPermiso('solo_responsable_sst', 'Tu rol es de consulta: solo el responsable SST puede configurar el esquema de vacunas.');

export interface VacunasService {
  obtenerConfig(admin: AdminSesionActiva): Promise<ConfigVacunas>;
  /** Las fechas estimadas se recalculan solas; las revisiones hechas no cambian. */
  guardarConfig(admin: AdminSesionActiva, config: ConfigVacunas): Promise<ConfigVacunas>;
  /** Avisa una sola vez cada dosis atrasada. Devuelve cuántos avisos nuevos salieron. */
  avisarAtrasadas(empresaId: string): Promise<number>;
}

export interface VacunasServiceDeps {
  readonly vacunas: VacunasRepository;
  readonly contratistas: Pick<ContratistasRepository, 'listRequisitosEmpresa'>;
  readonly programas: Pick<ProgramasRepository, 'findInscripcion' | 'findPorId' | 'findActivoDeEmpresa'>;
  readonly programa: Pick<ProgramaService, 'sincronizar'>;
  readonly avisos: Pick<AvisosRepository, 'crear'>;
  readonly ahora: () => Date;
}

/** Reglas de los documentos que pide la versión de cada persona (la suya o, si no ha empezado, la publicada). */
function lectorDeReglas({ programas }: VacunasServiceDeps, empresaId: string) {
  const leidas = new Map<string | null, Promise<readonly ReglaRequisito[]>>();
  const leer = async (programaId: string | null) => {
    const suyo = programaId ? await programas.findPorId(programaId) : null;
    const programa = suyo?.empresaId === empresaId ? suyo : await programas.findActivoDeEmpresa(empresaId, 'contratista');
    return programa ? reglasDeDocumentos(actividadesEnOrden(programa)) : [];
  };
  return async (trabajadorId: string) => {
    const programaId = await programas.findInscripcion(trabajadorId, 'contratista');
    const previas = leidas.get(programaId) ?? leer(programaId);
    leidas.set(programaId, previas);
    return previas;
  };
}

async function avisarAtrasadas(deps: VacunasServiceDeps, empresaId: string): Promise<number> {
  const { vacunas, contratistas, programa, avisos, ahora } = deps;
  // Sin una dosis cargada no hay fecha de la siguiente: solo se revisa a quien ya empezó su esquema.
  const dosis = await vacunas.listDosisEmpresa(empresaId);
  if (dosis.length === 0) return 0;
  const [config, registros] = await Promise.all([vacunas.config(empresaId), contratistas.listRequisitosEmpresa(empresaId)]);
  const reglasDe = lectorDeReglas(deps, empresaId);
  const momento = ahora();
  const dia = fechaBogota(momento);
  const pendientes = [];
  for (const trabajadorId of new Set(dosis.map((d) => d.trabajadorId))) {
    const suyas = <T extends { readonly trabajadorId: string }>(filas: readonly T[]) =>
      filas.filter((f) => f.trabajadorId === trabajadorId);
    const calculados = calcularRequisitos(await reglasDe(trabajadorId), suyas(registros), suyas(dosis), config, momento);
    pendientes.push(...dosisAtrasadas(calculados, config.margenDias).map((d) => avisoAtrasada({ empresaId, trabajadorId, dia }, d)));
  }
  const nuevos = await avisos.crear(pendientes);
  // El esquema deja de contar como hecho en su recorrido (solo el día en que se atrasa).
  for (const trabajadorId of new Set(nuevos)) await programa.sincronizar({ trabajadorId, empresaId, audiencia: 'contratista' });
  return nuevos.length;
}

export function createVacunasService(deps: VacunasServiceDeps): VacunasService {
  const { vacunas } = deps;
  async function obtenerConfig(admin: AdminSesionActiva) {
    if (admin.rol !== 'sst') throw soloSst();
    return vacunas.config(admin.empresaId);
  }
  return {
    obtenerConfig,
    async guardarConfig(admin, config) {
      const antes = await obtenerConfig(admin);
      if (json(antes) === json(config)) return antes;
      await vacunas.guardarConfig(admin.empresaId, admin.adminId, config, { antes: json(antes), despues: json(config) });
      return vacunas.config(admin.empresaId);
    },
    avisarAtrasadas: (empresaId) => avisarAtrasadas(deps, empresaId),
  };
}
