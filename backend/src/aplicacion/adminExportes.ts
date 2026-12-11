/** Exportaciones del panel (CSV, matriz .xlsx y consolidado de peligros): casos de uso de `AdminService`. */
import { consolidarPeligros } from '../dominio/peligros.ts';
import { errores } from '../dominio/errores.ts';
import { fechaBogota } from '../dominio/certificados.ts';
import { PLANTILLA_SST011_XLSX_BASE64 } from '../assets/plantillaSst011.ts';
import { base64ABytes } from './formatoPdf.ts';
import { filasMatriz, generarMatrizXlsx } from './matrizSociodemografica.ts';
import { actividadesEnOrden } from '../dominio/programa.ts';
import { csvPeligros } from '../dominio/admin.ts';
import { csvCumplimiento, type GrupoCumplimiento } from '../dominio/cumplimientoCsv.ts';
import type { TipoTrabajador } from '@volador/shared';
import type { ProgramaEmpresa } from '../puertos/programa.ts';
import { idsDeProgramas, programasPublicados } from './adminLista.ts';
import { aCursoAdmin } from './adminMapeos.ts';
import type { AdminService, ContextoAdmin } from './admin.ts';

export const CODIGO_MATRIZ_SOCIODEMOGRAFICA = 'SST-FOR-011';

/**
 * Columnas = actividades publicadas del programa de un tipo; el avance se lee por su clave (estable entre versiones)
 * para incluir a quienes siguen en una versión anterior. Cada tipo por separado: sus claves y sus personas.
 */
async function grupoDe(ctx: ContextoAdmin, tipo: TipoTrabajador, programa: ProgramaEmpresa | null): Promise<GrupoCumplimiento> {
  const actividades = programa ? actividadesEnOrden(programa) : [];
  const claves = actividades.flatMap((a) => {
    const clave = programa?.claves[a.id];
    return clave ? [clave] : [];
  });
  const idPorClave = new Map(actividades.map((a) => [programa?.claves[a.id] ?? a.id, a.id]));
  const porClave = claves.length > 0 ? await ctx.programas.listProgresoDeClaves(claves) : [];
  const registros = porClave.flatMap(({ clave, ...r }) => {
    const actividadId = idPorClave.get(clave);
    return actividadId ? [{ ...r, actividadId }] : [];
  });
  return { tipo, programa, actividades, registros };
}

export async function exportarCumplimiento(
  ctx: ContextoAdmin,
  ...[admin]: Parameters<AdminService['exportarCumplimiento']>
): ReturnType<AdminService['exportarCumplimiento']> {
  const { consultas, auditar, sufijoArchivo } = ctx;
  const publicados = await programasPublicados(ctx, admin.empresaId);
  const [{ filas }, trabajadores, contratistas] = await Promise.all([
    consultas.listar({ empresaId: admin.empresaId, programas: idsDeProgramas(publicados) }),
    grupoDe(ctx, 'Trabajador', publicados.trabajador),
    grupoDe(ctx, 'Contratista', publicados.contratista),
  ]);
  await auditar(admin, {
    accion: 'exportar_cumplimiento',
    entidad: 'exportacion',
    entidadId: null,
    detalle: {
      filas: filas.length,
      trabajadores: filas.filter((f) => f.tipo === 'Trabajador').length,
      contratistas: filas.filter((f) => f.tipo === 'Contratista').length,
    },
  });
  return {
    contenido: csvCumplimiento(filas, [trabajadores, contratistas]),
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
    // Solo las de quienes van en la matriz (sin retirados ni cuentas de prueba).
    detalle: {
      filas: filas.length,
      respondidas: respuestas.filter((r) => trabajadoresEmpresa.some((t) => t.id === r.trabajadorId)).length,
    },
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
