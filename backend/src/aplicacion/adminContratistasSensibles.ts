/** Dato de salud del contratista (Ley 1581): concepto de aptitud médica y rastro de cada apertura. */
import { esRequisitoSensible, type ContratistaDetalle, type RequisitoContratista } from '@volador/shared';
import { errores } from '../dominio/errores.ts';
import { aConceptoMedico, tieneRestriccion } from '../dominio/soportesContratista.ts';
import { soloEstadoVacuna } from '../dominio/vacunas.ts';
import type { AdminSesionActiva } from '../puertos/admin.ts';
import type { ArchivoContratista } from '../puertos/contratistas.ts';
import type { AdminContratistasService, ContextoAdminContratistas } from './adminContratistas.ts';
import { json } from './contenidoComun.ts';

/** Una fila por cada vista o descarga de un soporte sensible. Solo dice el requisito. */
export async function registrarVista(
  ctx: ContextoAdminContratistas,
  admin: AdminSesionActiva,
  archivo: Pick<ArchivoContratista, 'id' | 'requisito'>,
): Promise<void> {
  if (!esRequisitoSensible(archivo.requisito)) return;
  await ctx.auditar(admin, {
    accion: 'ver_documento_sensible',
    entidad: 'soporte_contratista',
    entidadId: archivo.id,
    detalle: { antes: null, despues: json({ requisito: archivo.requisito }) },
  });
}

export async function conceptoMedico(
  ctx: ContextoAdminContratistas,
  ...[admin, archivoId]: Parameters<AdminContratistasService['conceptoMedico']>
): ReturnType<AdminContratistasService['conceptoMedico']> {
  const archivo = await ctx.archivoDeEmpresa(admin, archivoId);
  await ctx.exigirSst(admin, 'ver_concepto', 'contratista_archivos', archivo.id);
  const concepto = aConceptoMedico(archivo.metadatos);
  if (!concepto) throw errores.archivoNoEncontrado();
  // Primero el rastro: si no se puede auditar, no se muestra.
  await registrarVista(ctx, admin, archivo);
  return concepto;
}

/** El último certificado médico con concepto aplazado o no apto (o sin datos) no se puede aprobar. */
export async function exigirAprobable(ctx: ContextoAdminContratistas, trabajadorId: string, requisito: RequisitoContratista) {
  if (requisito !== 'aptitud_medica') return;
  const ultimo = (await ctx.contratistas.listArchivos(trabajadorId)).find((a) => a.requisito === requisito);
  if (!ultimo?.metadatos || tieneRestriccion(ultimo.metadatos)) throw errores.aptitudConRestriccion();
}

/** Rol consulta: de un requisito sensible ve solo el estado y la vigencia, sin archivos, fechas de las dosis ni motivos. */
export function soloEstado(requisito: ContratistaDetalle['requisitos'][number]): ContratistaDetalle['requisitos'][number] {
  if (!esRequisitoSensible(requisito.requisito)) return requisito;
  const vacuna = requisito.vacuna && soloEstadoVacuna(requisito.vacuna);
  return { ...requisito, archivos: [], noPoseeMotivo: null, rechazoMotivo: null, vacuna };
}
