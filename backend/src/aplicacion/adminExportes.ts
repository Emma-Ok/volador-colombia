/** Exportaciones del panel (CSV, matriz .xlsx y consolidado de peligros): casos de uso de `AdminService`. */
import { consolidarPeligros } from '../dominio/peligros.ts';
import { errores } from '../dominio/errores.ts';
import { fechaBogota } from '../dominio/certificados.ts';
import { PLANTILLA_SST011_XLSX_BASE64 } from '../assets/plantillaSst011.ts';
import { base64ABytes } from './formatoPdf.ts';
import { filasMatriz, generarMatrizXlsx } from './matrizSociodemografica.ts';
import { actividadesEnOrden } from '../dominio/programa.ts';
import { csvCumplimiento, csvPeligros } from '../dominio/admin.ts';
import { aCursoAdmin } from './adminMapeos.ts';
import type { AdminService, ContextoAdmin } from './admin.ts';

export const CODIGO_MATRIZ_SOCIODEMOGRAFICA = 'SST-FOR-011';

export async function exportarCumplimiento(
  ctx: ContextoAdmin,
  ...[admin]: Parameters<AdminService['exportarCumplimiento']>
): ReturnType<AdminService['exportarCumplimiento']> {
  const { consultas, programas, auditar, sufijoArchivo } = ctx;
  const activo = await programas.findActivoDeEmpresa(admin.empresaId, 'trabajador');
  const actividades = activo ? actividadesEnOrden(activo) : [];
  // Columnas = actividades publicadas; el avance se lee por su clave (estable entre versiones) para incluir a
  // quienes siguen en una versión anterior.
  const claves = actividades.flatMap((a) => {
    const clave = activo?.claves[a.id];
    return clave ? [clave] : [];
  });
  const idPorClave = new Map(actividades.map((a) => [activo?.claves[a.id] ?? a.id, a.id]));
  const [{ filas }, porClave] = await Promise.all([
    consultas.listar({ empresaId: admin.empresaId, programaId: activo?.id ?? null }),
    claves.length > 0 ? programas.listProgresoDeClaves(claves) : Promise.resolve([]),
  ]);
  const registros = porClave.flatMap(({ clave, ...r }) => {
    const actividadId = idPorClave.get(clave);
    return actividadId ? [{ ...r, actividadId }] : [];
  });
  await auditar(admin, { accion: 'exportar_cumplimiento', entidad: 'exportacion', entidadId: null, detalle: { filas: filas.length } });
  return {
    contenido: csvCumplimiento(filas, activo, actividades, registros),
    nombreArchivo: `cumplimiento-${sufijoArchivo(admin)}.csv`,
  };
}

export async function exportarPeligros(
  ctx: ContextoAdmin,
  ...[admin]: Parameters<AdminService['exportarPeligros']>
): ReturnType<AdminService['exportarPeligros']> {
  const { peligros, cursoPrincipal, auditar, sufijoArchivo } = ctx;
  const curso = await cursoPrincipal(admin.empresaId);
  const identificaciones = curso ? await peligros.listIdentificaciones(admin.empresaId, curso.id) : [];
  await auditar(admin, {
    accion: 'exportar_peligros',
    entidad: 'exportacion',
    entidadId: null,
    detalle: { reportes: identificaciones.length },
  });
  return { contenido: csvPeligros(identificaciones), nombreArchivo: `peligros-${sufijoArchivo(admin)}.csv` };
}

export async function matrizSociodemografica(
  ctx: ContextoAdmin,
  ...[admin]: Parameters<AdminService['matrizSociodemografica']>
): ReturnType<AdminService['matrizSociodemografica']> {
  const { formatos, ahora, auditar, sufijoArchivo } = ctx;
  if (admin.rol !== 'sst') {
    await auditar(admin, { accion: 'matriz_denegada', entidad: 'exportacion', entidadId: null, detalle: { rol: admin.rol } });
    throw errores.datosSensibles();
  }
  const formato = await formatos.findFormatoPorCodigo(admin.empresaId, CODIGO_MATRIZ_SOCIODEMOGRAFICA);
  if (!formato) throw errores.matrizNoDisponible();
  const [trabajadoresEmpresa, respuestas] = await Promise.all([
    formatos.listTrabajadoresConPerfil(admin.empresaId),
    formatos.listRespuestasDeFormato(formato.id),
  ]);
  const filas = filasMatriz(
    formato.esquema,
    trabajadoresEmpresa,
    new Map(respuestas.map((r) => [r.trabajadorId, r.datos])),
    admin.empresaNombre,
    fechaBogota(ahora()),
  );
  const contenido = generarMatrizXlsx(base64ABytes(PLANTILLA_SST011_XLSX_BASE64), formato.esquema, filas);
  await auditar(admin, {
    accion: 'exportar_matriz_sociodemografica',
    entidad: 'exportacion',
    entidadId: null,
    detalle: { filas: filas.length, respondidas: respuestas.length },
  });
  return { contenido, nombreArchivo: `SST-FOR-011-matriz-sociodemografica-${sufijoArchivo(admin)}.xlsx` };
}

export async function consolidadoPeligros(
  ctx: ContextoAdmin,
  ...[admin]: Parameters<AdminService['consolidadoPeligros']>
): ReturnType<AdminService['consolidadoPeligros']> {
  const { peligros, contexto } = ctx;
  const { curso, version } = await contexto(admin.empresaId);
  const identificaciones = curso ? await peligros.listIdentificaciones(admin.empresaId, curso.id) : [];
  return { curso: aCursoAdmin(curso, version), ...consolidarPeligros(identificaciones) };
}
