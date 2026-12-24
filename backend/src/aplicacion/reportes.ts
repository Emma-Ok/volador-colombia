import {
  LIMITES_REPORTE,
  RUTAS_REPORTE,
  type CanalPublico,
  type CrearReportePayloadSchema,
  type FormularioReporte,
  type MisReportes,
  type ReporteCreado,
  type SesionTrabajador,
} from '@volador/shared';
import type { z } from 'zod';
import { EXTENSION_FOTO, aMiReporte, enlaceReporte, erroresReportes, tipoFotoPorFirma, valoresNotificacion } from '../dominio/reportes.ts';
import { errores } from '../dominio/errores.ts';
import { log } from '../lib/log.ts';
import { qrReportesSvg } from '../lib/qr.ts';
import type { EmpresaCanal, ReporteRegistro, ReportesRepository } from '../puertos/reportes.ts';
import type { Notificador } from './notificaciones.ts';

/** Foto recibida tal cual (cuerpo crudo) con el tipo que declaró el navegador y su clave de idempotencia. */
export interface FotoSubida {
  readonly contenido: Uint8Array;
  readonly tipoDeclarado: string;
  readonly clave: string | null;
}

/** De dónde sale la empresa del canal público: `?empresa=`, la sesión o la única empresa registrada. */
export interface OrigenCanal {
  readonly codigo: string | null;
  readonly sesion: SesionTrabajador | null;
}

export interface ReportesService {
  /** Categorías activas y la sede de la persona (para prellenar). */
  formulario(sesion: SesionTrabajador): Promise<FormularioReporte>;
  /** Crea el reporte y avisa en el panel; con la misma clave devuelve el ya creado (reintento por la señal). */
  crear(sesion: SesionTrabajador, payload: z.output<typeof CrearReportePayloadSchema>, clave: string | null): Promise<ReporteCreado>;
  /** Una foto por reporte (solo el dueño); repetir con la misma clave no sube otra. */
  subirFoto(sesion: SesionTrabajador, reporteId: string, foto: FotoSubida): Promise<ReporteCreado>;
  mios(sesion: SesionTrabajador): Promise<MisReportes>;
  canal(origen: OrigenCanal): Promise<CanalPublico>;
  /** QR (SVG) de `<origen>/sst/reportes/nuevo?empresa=CODIGO`. */
  qr(origenUrl: string, origen: OrigenCanal): Promise<string>;
}

export interface ReportesServiceDeps {
  readonly reportes: ReportesRepository;
  readonly notificador: Notificador;
  readonly ahora: () => Date;
  readonly bytesAleatorios?: (n: number) => Uint8Array;
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

function aCreado(r: ReporteRegistro): ReporteCreado {
  return { id: r.id, consecutivo: r.consecutivo, estado: r.estado, creadoEn: r.createdAt, tieneFoto: r.fotoPath !== null };
}

/** Categorías de la empresa (crea las de por defecto si falta la fila de ajustes: empresa anterior a la 0029). */
async function categoriasDe(reportes: ReportesRepository, empresaId: string) {
  const categorias = await reportes.listCategorias(empresaId);
  if (categorias.length > 0) return categorias;
  await reportes.asegurarPorDefecto(empresaId);
  return reportes.listCategorias(empresaId);
}

async function empresaDelCanal(reportes: ReportesRepository, origen: OrigenCanal): Promise<EmpresaCanal | null> {
  const codigo = origen.codigo?.trim().toUpperCase();
  if (codigo) {
    const porCodigo = await reportes.findEmpresaPorCodigo(codigo);
    if (porCodigo) return porCodigo;
  }
  if (origen.sesion) return reportes.findEmpresa(origen.sesion.empresaId);
  return reportes.empresaUnica();
}

/** Tipo real de la foto (por su firma), que debe ser uno permitido y coincidir con el declarado. */
function tipoValidado(foto: FotoSubida) {
  if (foto.contenido.byteLength === 0) throw erroresReportes.fotoVacia();
  if (foto.contenido.byteLength > LIMITES_REPORTE.fotoMaxBytes) throw erroresReportes.fotoDemasiadoGrande();
  const declarado = foto.tipoDeclarado.split(';')[0]?.trim().toLowerCase() ?? '';
  const real = tipoFotoPorFirma(foto.contenido);
  if (!real || real !== declarado) throw erroresReportes.fotoTipoInvalido();
  return real;
}

interface ContextoReportes {
  readonly reportes: ReportesRepository;
  readonly notificador: Notificador;
  readonly ahora: () => Date;
  readonly aleatorios: (n: number) => Uint8Array;
}

/** El reporte de esa persona; uno ajeno es 404 (no revela que existe). */
async function propio(ctx: ContextoReportes, sesion: SesionTrabajador, reporteId: string): Promise<ReporteRegistro> {
  const r = await ctx.reportes.findDeEmpresa(reporteId, sesion.empresaId);
  if (r?.trabajadorId !== sesion.trabajadorId) throw erroresReportes.noEncontrado();
  return r;
}

async function canal(ctx: ContextoReportes, origen: OrigenCanal): Promise<CanalPublico> {
  const { reportes } = ctx;
  const empresa = await empresaDelCanal(reportes, origen);
  if (!empresa) return { canal: 'interno', url: null, codigoEmpresa: null };
  let ajuste = await reportes.findCanal(empresa.id);
  if (!ajuste) {
    await reportes.asegurarPorDefecto(empresa.id);
    ajuste = await reportes.findCanal(empresa.id);
  }
  const url = ajuste?.canal === 'externo' ? ajuste.url : null;
  return { canal: url ? 'externo' : 'interno', url, codigoEmpresa: empresa.codigo };
}

async function formulario(ctx: ContextoReportes, sesion: SesionTrabajador): Promise<FormularioReporte> {
  const [categorias, sede] = await Promise.all([categoriasDe(ctx.reportes, sesion.empresaId), ctx.reportes.sedeDe(sesion.trabajadorId)]);
  return {
    categorias: categorias.filter((c) => c.activa).map((c) => ({ id: c.id, nombre: c.nombre, descripcion: c.descripcion })),
    sede,
  };
}

async function crear(ctx: ContextoReportes, ...[sesion, payload, clave]: Parameters<ReportesService['crear']>): Promise<ReporteCreado> {
  const { reportes, notificador } = ctx;
  if (clave) {
    const previo = await reportes.findPorClave(sesion.trabajadorId, clave);
    if (previo) return aCreado(previo);
  }
  const categoria = (await categoriasDe(reportes, sesion.empresaId)).find((c) => c.id === payload.categoriaId && c.activa);
  if (!categoria) throw erroresReportes.categoriaInvalida();
  const creado = await reportes.crear({
    empresaId: sesion.empresaId,
    trabajadorId: sesion.trabajadorId,
    tipo: payload.tipo,
    categoriaId: categoria.id,
    lugar: payload.lugar,
    sede: payload.sede ?? null,
    descripcion: payload.descripcion,
    claveIdempotencia: clave,
  });
  if (creado === 'clave_duplicada') {
    // Dos envíos simultáneos con la misma clave: el otro ya lo guardó (y avisó).
    const previo = clave ? await reportes.findPorClave(sesion.trabajadorId, clave) : null;
    if (!previo) throw errores.baseDeDatos();
    return aCreado(previo);
  }
  // Nunca rompe la creación: si falla, queda en el log y el reporte sigue guardado.
  await notificador.notificar('reporte_condicion_nuevo', {
    trabajadorId: sesion.trabajadorId,
    valores: valoresNotificacion(creado),
    entidad: { tipo: 'reporte_condicion', id: creado.id },
    enlace: enlaceReporte(creado.id),
  });
  // Después del aviso: si este paso fallara, el reintento devuelve el mismo reporte y el aviso ya salió.
  await reportes.crearEvento({
    reporteId: creado.id,
    empresaId: creado.empresaId,
    adminId: null,
    tipo: 'creado',
    comentario: null,
    antes: null,
    despues: null,
  });
  log.info('reporte_creado', { reporteId: creado.id, consecutivo: creado.consecutivo });
  return aCreado(creado);
}

async function subirFoto(
  ctx: ContextoReportes,
  ...[sesion, reporteId, foto]: Parameters<ReportesService['subirFoto']>
): Promise<ReporteCreado> {
  const { reportes, ahora, aleatorios } = ctx;
  const reporte = await propio(ctx, sesion, reporteId);
  if (reporte.fotoPath !== null) {
    if (foto.clave !== null && reporte.fotoClave === foto.clave) return aCreado(reporte);
    throw erroresReportes.fotoRegistrada();
  }
  const tipo = tipoValidado(foto);
  const path = `${sesion.empresaId}/${reporte.id}-${hex(aleatorios(16))}.${EXTENSION_FOTO[tipo]}`;
  await reportes.subirFoto(path, foto.contenido, tipo);
  const guardada = await reportes.guardarFoto(
    reporte.id,
    { path, mime: tipo, bytes: foto.contenido.byteLength, clave: foto.clave },
    ahora().toISOString(),
  );
  const actual = await propio(ctx, sesion, reporteId);
  if (!guardada) {
    // Otra subida ganó la carrera: esta copia sobra.
    await reportes.descartarFoto(path);
    if (foto.clave === null || actual.fotoClave !== foto.clave) throw erroresReportes.fotoRegistrada();
  }
  return aCreado(actual);
}

export function createReportesService(deps: ReportesServiceDeps): ReportesService {
  const ctx: ContextoReportes = {
    reportes: deps.reportes,
    notificador: deps.notificador,
    ahora: deps.ahora,
    aleatorios: deps.bytesAleatorios ?? ((n: number) => crypto.getRandomValues(new Uint8Array(n))),
  };
  return {
    formulario: (sesion) => formulario(ctx, sesion),
    crear: (...args) => crear(ctx, ...args),
    subirFoto: (...args) => subirFoto(ctx, ...args),
    async mios(sesion) {
      const lista = await ctx.reportes.listDeTrabajador(sesion.trabajadorId, LIMITES_REPORTE.misReportes);
      return { reportes: lista.map(aMiReporte) };
    },
    canal: (origen) => canal(ctx, origen),
    async qr(origenUrl, origen) {
      const { codigoEmpresa } = await canal(ctx, origen);
      const query = codigoEmpresa ? `?empresa=${encodeURIComponent(codigoEmpresa)}` : '';
      const destino = `${origenUrl}${RUTAS_REPORTE.nuevo}${query}`;
      return qrReportesSvg(destino, 'Reportar actos y condiciones inseguras');
    },
  };
}
