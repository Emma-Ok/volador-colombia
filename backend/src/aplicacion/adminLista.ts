/** Lista de trabajadores del panel (caso de uso `listar` de `AdminService`). */
import { REGLAS_ADMIN } from '@volador/shared';
import type { DatosListaTrabajador } from '../puertos/acceso.ts';
import { fechaBogota } from '../dominio/certificados.ts';
import type { AdminService, ContextoAdmin } from './admin.ts';

/** Fecha de alta en Bogotá; vacía si la fila desapareció entre las dos lecturas (borrado concurrente). */
function registradoEl(datos: DatosListaTrabajador | undefined): string {
  return datos ? fechaBogota(new Date(datos.registradoAt)) : '';
}

/** Lista paginada del panel: cumplimiento (función SQL) + datos de registro de cada fila de la página. */
export async function listarTrabajadores(
  ctx: ContextoAdmin,
  ...[admin, filtros]: Parameters<AdminService['listar']>
): ReturnType<AdminService['listar']> {
  const { trabajadores, consultas, programas } = ctx;
  const activo = await programas.findActivoDeEmpresa(admin.empresaId, 'trabajador');
  const porPagina = REGLAS_ADMIN.porPagina;
  const { filas, total } = await consultas.listar({
    empresaId: admin.empresaId,
    programaId: activo?.id ?? null,
    buscar: filtros.buscar,
    estado: filtros.estado,
    tipo: filtros.tipo,
    formatosPendientes: filtros.formatosPendientes,
    limite: porPagina,
    offset: (filtros.pagina - 1) * porPagina,
  });
  const datos = await trabajadores.datosDeLista(
    admin.empresaId,
    filas.map((f) => f.trabajadorId),
  );
  return {
    filas: filas.map((f) => ({
      id: f.trabajadorId,
      cedula: f.cedula,
      nombre: f.nombre,
      cargo: f.cargo,
      tipo: f.tipo,
      empresaContratista: datos.get(f.trabajadorId)?.empresaContratista ?? null,
      registradoEl: registradoEl(datos.get(f.trabajadorId)),
      estado: f.estado,
      actividadesCompletadas: f.actividadesCompletadas,
      actividadesTotal: f.actividadesTotal,
      porcentajeVideo: f.porcentajeVideo,
      videoCompletado: f.videoCompletado,
      intentosUsados: f.intentosUsados,
      mejorPuntaje: f.mejorPuntaje,
      totalPreguntas: f.totalPreguntas,
      peligros: f.peligros,
      certificadoCodigo: f.certificadoCodigo,
      certificadoFecha: f.certificadoFecha,
      certificadoRevocado: f.certificadoRevocado,
      sinFechaExpedicion: datos.get(f.trabajadorId)?.sinFechaExpedicion ?? false,
    })),
    total,
    pagina: filtros.pagina,
    porPagina,
  };
}
