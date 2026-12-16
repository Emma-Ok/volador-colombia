/** Revisión de una dosis de vacuna (0037): la única forma de aprobar o rechazar una vacuna. */
import type { RevisarDosis, VacunaId } from '@volador/shared';
import { fechaBogota } from '../dominio/certificados.ts';
import { esVacuna } from '../dominio/contratistas.ts';
import { errores } from '../dominio/errores.ts';
import { avisoRechazada, cambiosDeVacuna } from '../dominio/vacunas.ts';
import { describirError, log } from '../lib/log.ts';
import type { AdminSesionActiva } from '../puertos/admin.ts';
import type { ArchivoContratista } from '../puertos/contratistas.ts';
import type { AdminContratistasService, ContextoAdminContratistas } from './adminContratistas.ts';
import { detalleContratista } from './adminContratistasDetalle.ts';
import { json } from './contenidoComun.ts';
import { requisitosCalculados } from './vacunas.ts';

/** La dosis del archivo, si es el vigente de una vacuna que pide el programa de la persona. */
async function dosisVigente(ctx: ContextoAdminContratistas, admin: AdminSesionActiva, archivo: ArchivoContratista, requisito: VacunaId) {
  const { empresaId } = admin;
  const { trabajadorId } = archivo;
  const [info, registros] = await Promise.all([ctx.contexto(empresaId, trabajadorId), ctx.contratistas.listRequisitos(trabajadorId)]);
  const regla = info?.reglas.get(requisito);
  if (!regla) throw errores.requisitoNoEncontrado();
  const calculados = await requisitosCalculados(ctx.deps, { empresaId, trabajadorId }, [regla], registros);
  const vacuna = calculados.vacunas.get(requisito);
  const dosis = vacuna?.dosis.find((d) => d.archivoId === archivo.id);
  // Ya hay un archivo más reciente de esa dosis (o el esquema dejó de pedirla).
  if (!dosis) throw errores.dosisCambio();
  return { regla, registros, dosis };
}

function estadoAntes(estado: string): 'por_revisar' | RevisarDosis['estado'] {
  return estado === 'aprobada' || estado === 'rechazada' ? estado : 'por_revisar';
}

/** El aviso no tumba la revisión, que ya quedó guardada. */
async function avisarRechazo(
  ctx: ContextoAdminContratistas,
  admin: AdminSesionActiva,
  aviso: Parameters<typeof avisoRechazada>[1],
  trabajadorId: string,
) {
  try {
    await ctx.deps.avisos.crear([avisoRechazada({ empresaId: admin.empresaId, trabajadorId, dia: fechaBogota(ctx.ahora()) }, aviso)]);
  } catch (error) {
    log.error('aviso_dosis_fallido', { archivoId: aviso.archivoId, ...describirError(error) });
  }
}

export async function revisarDosis(
  ctx: ContextoAdminContratistas,
  ...[admin, trabajadorId, archivoId, revision]: Parameters<AdminContratistasService['revisarDosis']>
): ReturnType<AdminContratistasService['revisarDosis']> {
  const { deps, contratistas, ahora, exigirSst, contratistaActivo } = ctx;
  await exigirSst(admin, 'revisar_dosis', 'contratista_archivos', archivoId);
  const t = await contratistaActivo(admin, trabajadorId);
  const archivo = await contratistas.findArchivo(archivoId);
  if (!archivo || archivo.trabajadorId !== t.id || !esVacuna(archivo.requisito)) throw errores.archivoNoEncontrado();
  const { requisito } = archivo;
  const { regla, registros, dosis } = await dosisVigente(ctx, admin, archivo, requisito);
  if (dosis.estado === revision.estado) throw errores.dosisYaRevisada();
  const motivo = revision.estado === 'rechazada' ? revision.motivo : null;
  const comun = { vacuna: requisito, dosis: dosis.dosis };
  const guardada = await deps.vacunas.revisar({
    archivoId,
    empresaId: admin.empresaId,
    adminId: admin.adminId,
    antes: estadoAntes(dosis.estado),
    estado: revision.estado,
    motivo,
    detalle: {
      antes: json({ ...comun, estado: dosis.estado, motivo: dosis.motivo }),
      despues: json({ ...comun, estado: revision.estado, motivo }),
    },
  });
  if (!guardada) throw errores.dosisCambio();

  // Copia del estado calculado para quien lea la tabla; "No poseo" no se toca.
  const { vacunas } = await requisitosCalculados(deps, { empresaId: admin.empresaId, trabajadorId: t.id }, [regla], registros);
  const vacuna = vacunas.get(requisito);
  if (vacuna && registros.find((r) => r.requisito === requisito)?.estado !== 'no_posee') {
    const momento = ahora().toISOString();
    await contratistas.guardarRequisito(
      t.id,
      requisito,
      { ...cambiosDeVacuna(vacuna), revisadoAt: momento, revisadoPor: admin.adminId },
      momento,
    );
  }
  await deps.programa.sincronizar({ trabajadorId: t.id, empresaId: admin.empresaId, audiencia: 'contratista' });
  if (motivo !== null) await avisarRechazo(ctx, admin, { archivoId, requisito, dosis: dosis.dosis, motivo }, t.id);
  return detalleContratista(ctx, admin, t.id);
}
