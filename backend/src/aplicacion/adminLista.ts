/** Lista y resumen del panel (casos de uso `listar` y `resumen` de `AdminService`): trabajadores y contratistas. */
import { REGLAS_ADMIN, TIPOS_TRABAJADOR, type ConteosAdmin, type TipoTrabajador } from '@volador/shared';
import type { ConteosCumplimiento, ProgramasPorAudiencia } from '../puertos/admin.ts';
import type { ProgramaEmpresa } from '../puertos/programa.ts';
import { fechaBogota } from '../dominio/certificados.ts';
import { porcentajeCumplimiento } from '../dominio/admin.ts';
import { aCursoAdmin, aProgramaAdmin } from './adminMapeos.ts';
import type { AdminService, ContextoAdmin } from './admin.ts';

/** Programa publicado de cada audiencia: cada persona se mide con el de la suya (la inscrita manda, en SQL). */
export async function programasPublicados(
  ctx: ContextoAdmin,
  empresaId: string,
): Promise<{ readonly trabajador: ProgramaEmpresa | null; readonly contratista: ProgramaEmpresa | null }> {
  const [trabajador, contratista] = await Promise.all([
    ctx.programas.findActivoDeEmpresa(empresaId, 'trabajador'),
    ctx.programas.findActivoDeEmpresa(empresaId, 'contratista'),
  ]);
  return { trabajador, contratista };
}

export const idsDeProgramas = (p: Awaited<ReturnType<typeof programasPublicados>>): ProgramasPorAudiencia => ({
  trabajador: p.trabajador?.id ?? null,
  contratista: p.contratista?.id ?? null,
});

const conPorcentaje = (c: ConteosCumplimiento): ConteosAdmin => ({
  ...c,
  porcentajeCumplimiento: porcentajeCumplimiento(c.completados, c.personas),
});

/** Totales = suma de los dos tipos (el porcentaje se recalcula, no se promedia). */
function sumar(porTipo: Readonly<Record<TipoTrabajador, ConteosCumplimiento>>): ConteosCumplimiento {
  const claves = [
    'personas',
    'completados',
    'enProgreso',
    'sinIniciar',
    'vencidos',
    'porVencer',
    'certificadosEmitidos',
    'certificadosRevocados',
    'sinFechaExpedicion',
  ] as const;
  return Object.fromEntries(claves.map((k) => [k, TIPOS_TRABAJADOR.reduce((n, t) => n + porTipo[t][k], 0)])) as Record<
    (typeof claves)[number],
    number
  >;
}

export async function resumenPanel(
  ctx: ContextoAdmin,
  ...[admin]: Parameters<AdminService['resumen']>
): ReturnType<AdminService['resumen']> {
  const [{ curso, version }, publicados] = await Promise.all([ctx.contexto(admin.empresaId), programasPublicados(ctx, admin.empresaId)]);
  const porTipo = await ctx.consultas.resumen(admin.empresaId, idsDeProgramas(publicados));
  return {
    programa: aProgramaAdmin(publicados.trabajador),
    programaContratistas: aProgramaAdmin(publicados.contratista),
    curso: aCursoAdmin(curso, version),
    ...conPorcentaje(sumar(porTipo)),
    porTipo: { Trabajador: conPorcentaje(porTipo.Trabajador), Contratista: conPorcentaje(porTipo.Contratista) },
  };
}

/** Lista paginada del panel: una sola lectura (función SQL `admin_listar_personas_ciclo`, 0032). */
export async function listarTrabajadores(
  ctx: ContextoAdmin,
  ...[admin, filtros]: Parameters<AdminService['listar']>
): ReturnType<AdminService['listar']> {
  const publicados = await programasPublicados(ctx, admin.empresaId);
  const porPagina = REGLAS_ADMIN.porPagina;
  const { filas, total } = await ctx.consultas.listar({
    empresaId: admin.empresaId,
    programas: idsDeProgramas(publicados),
    buscar: filtros.buscar,
    estado: filtros.estado,
    tipo: filtros.tipo,
    formatosPendientes: filtros.formatosPendientes,
    situacion: filtros.situacion,
    induccion: filtros.induccion,
    // Interruptor solo del rol sst: para `consulta` se ignora.
    incluirPrueba: admin.rol === 'sst' && filtros.incluirPrueba,
    limite: porPagina,
    offset: (filtros.pagina - 1) * porPagina,
  });
  return {
    filas: filas.map((f) => ({
      id: f.trabajadorId,
      cedula: f.cedula,
      nombre: f.nombre,
      cargo: f.cargo,
      tipo: f.tipo,
      empresaContratista: f.empresaContratista,
      registradoEl: fechaBogota(new Date(f.registradoAt)),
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
      certificadoVenceEl: f.certificadoVenceEl,
      porVencer: f.porVencer,
      ciclo: f.ciclo,
      sinFechaExpedicion: f.sinFechaExpedicion,
      situacion: f.situacion,
      fechaRetiro: f.fechaRetiro,
      motivoRetiro: f.motivoRetiro,
      esPrueba: f.esPrueba,
    })),
    total,
    pagina: filtros.pagina,
    porPagina,
  };
}
