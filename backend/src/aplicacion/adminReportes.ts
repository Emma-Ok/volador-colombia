import {
  API_ADMIN,
  LIMITES_REPORTE,
  REGLAS_ADMIN,
  TRANSICIONES_REPORTE,
  type ActualizacionReporte,
  type ActualizarCanalPayloadSchema,
  type ActualizarCategoriaPayloadSchema,
  type CategoriaReporte,
  type ConfiguracionReportes,
  type CrearCategoriaPayloadSchema,
  type EnlaceFotoReporte,
  type EventoReporte,
  type FiltrosReportes,
  type ListaReportes,
  type ReporteDetalle,
  type TipoFotoReporte,
} from '@volador/shared';
import type { z } from 'zod';
import { fechaBogota } from '../dominio/certificados.ts';
import { errores } from '../dominio/errores.ts';
import { enlaceDePersona } from '../dominio/notificaciones.ts';
import { aFilaReporte, erroresReportes, planearCambio } from '../dominio/reportes.ts';
import { hmacSha256Hex, igualesHex } from '../lib/crypto.ts';
import type { AdminSesionActiva, AuditoriaRepository } from '../puertos/admin.ts';
import type { EventoReporteRegistro, ReportesRepository } from '../puertos/reportes.ts';
import { json } from './contenidoComun.ts';

export interface FotoReporteAdjunta {
  readonly contenido: Uint8Array;
  readonly tipo: TipoFotoReporte;
}

/** Gestión de los reportes en el panel. Consulta solo lee (403 al cambiar); cada cambio del rol `sst` va a `audit_log`. */
export interface AdminReportesService {
  listar(admin: AdminSesionActiva, filtros: FiltrosReportes): Promise<ListaReportes>;
  detalle(admin: AdminSesionActiva, id: string): Promise<ReporteDetalle>;
  actualizar(admin: AdminSesionActiva, id: string, cambio: ActualizacionReporte): Promise<ReporteDetalle>;
  /** Enlace firmado de 60 s, atado al admin; la consulta queda en `audit_log`. */
  enlaceFoto(admin: AdminSesionActiva, id: string): Promise<EnlaceFotoReporte>;
  foto(admin: AdminSesionActiva, token: string): Promise<FotoReporteAdjunta>;
  configuracion(admin: AdminSesionActiva): Promise<ConfiguracionReportes>;
  crearCategoria(admin: AdminSesionActiva, datos: z.output<typeof CrearCategoriaPayloadSchema>): Promise<ConfiguracionReportes>;
  actualizarCategoria(
    admin: AdminSesionActiva,
    id: string,
    cambios: z.output<typeof ActualizarCategoriaPayloadSchema>,
  ): Promise<ConfiguracionReportes>;
  ordenarCategorias(admin: AdminSesionActiva, ids: readonly string[]): Promise<ConfiguracionReportes>;
  actualizarCanal(admin: AdminSesionActiva, payload: z.output<typeof ActualizarCanalPayloadSchema>): Promise<ConfiguracionReportes>;
}

export interface AdminReportesServiceDeps {
  readonly reportes: ReportesRepository;
  readonly auditoria: AuditoriaRepository;
  readonly ahora: () => Date;
  /** Clave de los enlaces firmados (la misma de los formatos y los soportes de contratistas). */
  readonly claveEnlaces: string;
}

interface ContextoAdminReportes extends AdminReportesServiceDeps {
  readonly hoy: () => string;
}

function exigirSst(admin: AdminSesionActiva): void {
  if (admin.rol !== 'sst') throw erroresReportes.soloResponsableSst();
}

function aEvento(e: EventoReporteRegistro): EventoReporte {
  return { id: e.id, tipo: e.tipo, admin: e.admin, comentario: e.comentario, antes: e.antes, despues: e.despues, fecha: e.createdAt };
}

const firmaFoto = (ctx: ContextoAdminReportes, adminId: string, id: string, vence: number) =>
  hmacSha256Hex(ctx.claveEnlaces, `reporte-foto:${adminId}:${id}:${vence}`);

async function registrar(
  ctx: ContextoAdminReportes,
  admin: AdminSesionActiva,
  entrada: { accion: string; entidad: string; entidadId: string | null; detalle: Record<string, string | null> },
) {
  await ctx.auditoria.registrar({ adminId: admin.adminId, empresaId: admin.empresaId, ...entrada });
}

async function categoriasDe(ctx: ContextoAdminReportes, empresaId: string): Promise<CategoriaReporte[]> {
  const categorias = await ctx.reportes.listCategorias(empresaId);
  if (categorias.length > 0) return categorias;
  await ctx.reportes.asegurarPorDefecto(empresaId);
  return ctx.reportes.listCategorias(empresaId);
}

async function listar(ctx: ContextoAdminReportes, admin: AdminSesionActiva, filtros: FiltrosReportes): Promise<ListaReportes> {
  const hoy = ctx.hoy();
  const [{ filas, total }, contadores, categorias, sedes] = await Promise.all([
    ctx.reportes.listar(admin.empresaId, filtros, hoy),
    ctx.reportes.contadores(admin.empresaId, hoy),
    categoriasDe(ctx, admin.empresaId),
    ctx.reportes.sedes(admin.empresaId),
  ]);
  return {
    items: filas.map((r) => aFilaReporte(r, hoy)),
    total,
    pagina: filtros.pagina,
    porPagina: filtros.porPagina,
    contadores,
    categorias: categorias.map((c) => ({ id: c.id, nombre: c.nombre, activa: c.activa })),
    sedes,
  };
}

async function detalle(ctx: ContextoAdminReportes, admin: AdminSesionActiva, id: string): Promise<ReporteDetalle> {
  const r = await ctx.reportes.findDeEmpresa(id, admin.empresaId);
  if (!r) throw erroresReportes.noEncontrado();
  const [eventos, responsables] = await Promise.all([ctx.reportes.listEventos(r.id), ctx.reportes.listResponsables(admin.empresaId)]);
  return {
    ...aFilaReporte(r, ctx.hoy()),
    descripcion: r.descripcion,
    accionCorrectiva: r.accionCorrectiva,
    cerradoEn: r.cerradoEn,
    persona: { ...r.persona, enlace: enlaceDePersona(r.persona.id, r.persona.tipo) },
    historial: eventos.map(aEvento),
    responsables,
    transiciones: [...TRANSICIONES_REPORTE[r.estado]],
  };
}

async function actualizar(ctx: ContextoAdminReportes, ...[admin, id, cambio]: Parameters<AdminReportesService['actualizar']>) {
  exigirSst(admin);
  const actual = await ctx.reportes.findDeEmpresa(id, admin.empresaId);
  if (!actual) throw erroresReportes.noEncontrado();
  const iso = ctx.ahora().toISOString();
  const plan = planearCambio(actual, cambio, await ctx.reportes.listResponsables(admin.empresaId), iso);
  if (!plan.ok) throw plan.error;
  // Un comentario suelto no toca el reporte: quien lo hizo vería "actualizado" sin que nada cambiara.
  const soloComentario = Object.keys(plan.valor.cambios).length === 0;
  const guardado = soloComentario ? actual : await ctx.reportes.actualizar(actual, plan.valor.cambios, iso);
  if (!guardado) throw erroresReportes.reporteCambio();
  for (const evento of plan.valor.eventos) {
    await ctx.reportes.crearEvento({ ...evento, reporteId: actual.id, empresaId: admin.empresaId, adminId: admin.adminId });
  }
  const campos = (['estado', 'responsableAdminId', 'accionCorrectiva', 'fechaCompromiso'] as const).filter(
    (c) => plan.valor.cambios[c] !== undefined,
  );
  await registrar(ctx, admin, {
    accion: 'reporte_actualizado',
    entidad: 'reportes_condicion',
    entidadId: actual.id,
    detalle: {
      consecutivo: actual.consecutivo,
      antes: json(Object.fromEntries(campos.map((c) => [c, actual[c]]))),
      despues: json(Object.fromEntries(campos.map((c) => [c, guardado[c]]))),
      comentario: cambio.comentario ? 'sí' : null,
    },
  });
  return detalle(ctx, admin, actual.id);
}

async function enlaceFoto(ctx: ContextoAdminReportes, admin: AdminSesionActiva, id: string): Promise<EnlaceFotoReporte> {
  const r = await ctx.reportes.findDeEmpresa(id, admin.empresaId);
  if (!r) throw erroresReportes.noEncontrado();
  if (r.fotoPath === null) throw erroresReportes.sinFoto();
  const segundos = REGLAS_ADMIN.segundosEnlaceFormato;
  const vence = Math.floor(ctx.ahora().getTime() / 1000) + segundos;
  const token = `${r.id}.${vence}.${await firmaFoto(ctx, admin.adminId, r.id, vence)}`;
  await registrar(ctx, admin, {
    accion: 'reporte_foto_consultada',
    entidad: 'reportes_condicion',
    entidadId: r.id,
    detalle: { consecutivo: r.consecutivo },
  });
  return { url: API_ADMIN.reporteFoto(token), expiraEnSegundos: segundos };
}

async function foto(ctx: ContextoAdminReportes, admin: AdminSesionActiva, token: string): Promise<FotoReporteAdjunta> {
  const [id, venceTexto, firma] = token.split('.');
  const vence = Number(venceTexto);
  const vigente =
    id !== undefined &&
    firma !== undefined &&
    Number.isInteger(vence) &&
    vence >= Math.floor(ctx.ahora().getTime() / 1000) &&
    igualesHex(firma, await firmaFoto(ctx, admin.adminId, id, vence));
  if (!vigente) throw errores.enlaceVencido();
  const r = await ctx.reportes.findDeEmpresa(id, admin.empresaId);
  if (!r?.fotoPath || !r.fotoMime) throw erroresReportes.sinFoto();
  const contenido = await ctx.reportes.descargarFoto(r.fotoPath);
  if (!contenido) throw erroresReportes.sinFoto();
  return { contenido, tipo: r.fotoMime };
}

async function configuracion(ctx: ContextoAdminReportes, admin: AdminSesionActiva): Promise<ConfiguracionReportes> {
  const categorias = await categoriasDe(ctx, admin.empresaId);
  let canal = await ctx.reportes.findCanal(admin.empresaId);
  if (!canal) {
    await ctx.reportes.asegurarPorDefecto(admin.empresaId);
    canal = await ctx.reportes.findCanal(admin.empresaId);
  }
  if (!canal) throw errores.baseDeDatos();
  return { categorias, canal };
}

async function crearCategoria(ctx: ContextoAdminReportes, ...[admin, datos]: Parameters<AdminReportesService['crearCategoria']>) {
  exigirSst(admin);
  const actuales = await categoriasDe(ctx, admin.empresaId);
  if (actuales.length >= LIMITES_REPORTE.maxCategorias) throw erroresReportes.demasiadasCategorias();
  const orden = Math.max(0, ...actuales.map((c) => c.orden)) + 1;
  const creada = await ctx.reportes.crearCategoria(
    admin.empresaId,
    { nombre: datos.nombre, descripcion: datos.descripcion ?? null },
    orden,
  );
  if (creada === 'nombre_duplicado') throw erroresReportes.categoriaDuplicada();
  await registrar(ctx, admin, {
    accion: 'reporte_categoria_creada',
    entidad: 'reporte_categorias',
    entidadId: creada.id,
    detalle: { antes: null, despues: json(creada) },
  });
  return configuracion(ctx, admin);
}

async function actualizarCategoria(
  ctx: ContextoAdminReportes,
  ...[admin, id, cambios]: Parameters<AdminReportesService['actualizarCategoria']>
) {
  exigirSst(admin);
  const actuales = await categoriasDe(ctx, admin.empresaId);
  const antes = actuales.find((c) => c.id === id);
  if (!antes) throw erroresReportes.categoriaNoEncontrada();
  if (cambios.activa === false && !actuales.some((c) => c.activa && c.id !== id)) throw erroresReportes.sinCategoriasActivas();
  const despues = await ctx.reportes.actualizarCategoria(admin.empresaId, id, cambios, ctx.ahora().toISOString());
  if (despues === 'nombre_duplicado') throw erroresReportes.categoriaDuplicada();
  if (!despues) throw erroresReportes.categoriaNoEncontrada();
  await registrar(ctx, admin, {
    accion: 'reporte_categoria_actualizada',
    entidad: 'reporte_categorias',
    entidadId: id,
    detalle: { antes: json(antes), despues: json(despues) },
  });
  return configuracion(ctx, admin);
}

async function ordenarCategorias(ctx: ContextoAdminReportes, admin: AdminSesionActiva, ids: readonly string[]) {
  exigirSst(admin);
  const actuales = await categoriasDe(ctx, admin.empresaId);
  const completas = ids.length === actuales.length && actuales.every((c) => ids.includes(c.id));
  if (!completas) throw erroresReportes.ordenInvalido();
  await ctx.reportes.ordenarCategorias(admin.empresaId, ids, ctx.ahora().toISOString());
  const nombre = (id: string) => actuales.find((c) => c.id === id)?.nombre ?? id;
  await registrar(ctx, admin, {
    accion: 'reporte_categorias_ordenadas',
    entidad: 'reporte_categorias',
    entidadId: null,
    detalle: { antes: json(actuales.map((c) => c.nombre)), despues: json(ids.map(nombre)) },
  });
  return configuracion(ctx, admin);
}

async function actualizarCanal(ctx: ContextoAdminReportes, ...[admin, payload]: Parameters<AdminReportesService['actualizarCanal']>) {
  exigirSst(admin);
  const antes = await ctx.reportes.findCanal(admin.empresaId);
  const despues = await ctx.reportes.guardarCanal(admin.empresaId, payload.canal, payload.url, admin.adminId, ctx.ahora().toISOString());
  await registrar(ctx, admin, {
    accion: 'reporte_canal_actualizado',
    entidad: 'empresa_ajustes',
    entidadId: admin.empresaId,
    detalle: {
      antes: antes ? json({ canal: antes.canal, url: antes.url }) : null,
      despues: json({ canal: despues.canal, url: despues.url }),
    },
  });
  return configuracion(ctx, admin);
}

export function createAdminReportesService(deps: AdminReportesServiceDeps): AdminReportesService {
  const ctx: ContextoAdminReportes = { ...deps, hoy: () => fechaBogota(deps.ahora()) };
  return {
    listar: (...args) => listar(ctx, ...args),
    detalle: (...args) => detalle(ctx, ...args),
    actualizar: (...args) => actualizar(ctx, ...args),
    enlaceFoto: (...args) => enlaceFoto(ctx, ...args),
    foto: (...args) => foto(ctx, ...args),
    configuracion: (admin) => configuracion(ctx, admin),
    crearCategoria: (...args) => crearCategoria(ctx, ...args),
    actualizarCategoria: (...args) => actualizarCategoria(ctx, ...args),
    ordenarCategorias: (...args) => ordenarCategorias(ctx, ...args),
    actualizarCanal: (...args) => actualizarCanal(ctx, ...args),
  };
}
