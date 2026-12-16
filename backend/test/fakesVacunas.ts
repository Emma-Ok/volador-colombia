import type { ConfigVacunas } from '@volador/shared';
import { esVacuna } from '../src/dominio/contratistas.ts';
import { CONFIG_VACUNAS_POR_DEFECTO } from '../src/dominio/vacunas.ts';
import type { EntradaAuditoria } from '../src/puertos/admin.ts';
import type { ArchivoContratista } from '../src/puertos/contratistas.ts';
import type { DosisRegistrada, VacunasRepository } from '../src/puertos/vacunas.ts';

interface Fuentes {
  readonly archivos: readonly ArchivoContratista[];
  readonly auditoria: EntradaAuditoria[];
  /** Contratistas vigentes de la empresa. */
  readonly vigentes: (empresaId: string) => ReadonlySet<string>;
}

/** Doble de las vacunas por dosis: revisión y auditoría juntas, como las funciones SQL de la 0037. */
export function crearVacunasEnMemoria({ archivos, auditoria, vigentes }: Fuentes) {
  const revisiones = new Map<string, NonNullable<DosisRegistrada['revision']>>();
  const configs = new Map<string, ConfigVacunas>();

  const dosisDe = (incluye: (trabajadorId: string) => boolean): DosisRegistrada[] =>
    archivos
      .flatMap((a) =>
        esVacuna(a.requisito) && a.dosis !== null && incluye(a.trabajadorId)
          ? [
              {
                trabajadorId: a.trabajadorId,
                vacuna: a.requisito,
                archivoId: a.id,
                dosis: a.dosis,
                fechaAplicacion: a.fechaDosis,
                subidoAt: a.createdAt,
                revision: revisiones.get(a.id) ?? null,
              },
            ]
          : [],
      )
      .reverse();

  const repo: VacunasRepository = {
    config: async (empresaId) => configs.get(empresaId) ?? CONFIG_VACUNAS_POR_DEFECTO,
    async guardarConfig(empresaId, adminId, config, detalle) {
      configs.set(empresaId, config);
      auditoria.push({
        adminId,
        empresaId,
        accion: 'vacunas_esquema_actualizado',
        entidad: 'vacunas_esquema',
        entidadId: empresaId,
        detalle,
      });
    },
    listDosis: async (trabajadorId) => dosisDe((id) => id === trabajadorId),
    async listDosisEmpresa(empresaId) {
      const ids = vigentes(empresaId);
      return dosisDe((id) => ids.has(id));
    },
    async revisar({ archivoId, empresaId, adminId, antes, estado, motivo, detalle }) {
      if ((revisiones.get(archivoId)?.estado ?? 'por_revisar') !== antes) return false;
      revisiones.set(archivoId, { estado, motivo });
      auditoria.push({
        adminId,
        empresaId,
        accion: 'revisar_dosis_vacuna',
        entidad: 'contratista_archivos',
        entidadId: archivoId,
        detalle,
      });
      return true;
    },
  };
  return { repo, revisiones, configs };
}

/** Aprueba por la API todas las dosis cargadas de una vacuna, como lo haría el responsable SST. */
export async function aprobarDosis(
  request: (ruta: string, init: RequestInit) => Response | Promise<Response>,
  archivos: readonly ArchivoContratista[],
  vacunas: readonly string[],
  cookie: string,
): Promise<void> {
  for (const a of archivos.filter((x) => vacunas.includes(x.requisito))) {
    const res = await request(`/api/admin/contratistas/${a.trabajadorId}/vacunas/dosis/${a.id}/revision`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ estado: 'aprobada' }),
    });
    if (res.status !== 200) throw new Error(`no se aprobó ${a.requisito} dosis ${a.dosis}: ${res.status}`);
  }
}
