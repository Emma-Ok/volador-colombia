import {
  LIMITES_REPORTE,
  TEXTO_TIPO_REPORTE,
  erroresCambioReporte,
  reporteVencido,
  type ActualizacionReporte,
  type MiReporte,
  type ReporteFila,
  type ResponsableReporte,
  type TipoFotoReporte,
} from '@volador/shared';
import {
  ErrorConflicto,
  ErrorDemasiadoGrande,
  ErrorNoEncontrado,
  ErrorSinPermiso,
  ErrorTipoNoSoportado,
  ErrorValidacion,
} from './errores.ts';
import { err, ok, type Result } from './resultado.ts';
import type { ValoresEvento } from './notificaciones.ts';
import type { CambiosReporte, NuevoEventoReporte, ReporteConPersona, ReporteRegistro } from '../puertos/reportes.ts';

export const erroresReportes = {
  noEncontrado: () => new ErrorNoEncontrado('reporte_no_encontrado', 'Este reporte no existe.'),
  categoriaNoEncontrada: () => new ErrorNoEncontrado('categoria_no_encontrada', 'Esta categoría no existe.'),
  categoriaInvalida: () => new ErrorValidacion('categoria_invalida', 'Esa categoría ya no está disponible. Elige otra.'),
  categoriaDuplicada: () => new ErrorConflicto('categoria_duplicada', 'Ya existe una categoría con ese nombre.'),
  ordenInvalido: () => new ErrorValidacion('orden_invalido', 'El orden debe incluir todas las categorías una sola vez. Recarga la página.'),
  demasiadasCategorias: () =>
    new ErrorConflicto(
      'demasiadas_categorias',
      `Puedes tener hasta ${LIMITES_REPORTE.maxCategorias} categorías. Renombra o reutiliza una.`,
    ),
  sinCategoriasActivas: () =>
    new ErrorConflicto('sin_categorias_activas', 'Debe quedar al menos una categoría activa: sin ellas nadie podría reportar.'),
  claveInvalida: () => new ErrorValidacion('datos_invalidos', 'La clave del envío no es válida.'),
  fotoRegistrada: () => new ErrorConflicto('foto_registrada', 'Este reporte ya tiene su foto.'),
  fotoVacia: () => new ErrorValidacion('archivo_vacio', 'La foto está vacía.'),
  fotoDemasiadoGrande: () => new ErrorDemasiadoGrande('archivo_demasiado_grande', 'La foto supera los 5 MB.'),
  fotoTipoInvalido: () => new ErrorTipoNoSoportado('tipo_no_permitido', 'La foto debe ser una imagen JPG, PNG o WebP.'),
  sinFoto: () => new ErrorNoEncontrado('archivo_no_encontrado', 'Este reporte no tiene foto.'),
  soloResponsableSst: () =>
    new ErrorSinPermiso('solo_responsable_sst', 'Tu rol es de consulta: solo el responsable SST puede gestionar los reportes.'),
  responsableInvalido: () =>
    new ErrorValidacion('responsable_invalido', 'El responsable debe ser un responsable SST activo de tu empresa. Recarga la página.'),
  /** Otro admin lo gestionó entre la lectura y el guardado. */
  reporteCambio: () => new ErrorConflicto('reporte_cambio', 'Otra persona acaba de actualizar este reporte. Recarga la página.'),
  cambioInvalido: (codigo: string, mensaje: string) =>
    codigo === 'transicion_invalida' ? new ErrorConflicto(codigo, mensaje) : new ErrorValidacion(codigo, mensaje),
} as const;

/** Tipo real de la foto por sus primeros bytes (el Content-Type declarado no basta). */
export function tipoFotoPorFirma(bytes: Uint8Array): TipoFotoReporte | null {
  const empieza = (firma: readonly number[], desde = 0) => firma.every((b, i) => bytes[desde + i] === b);
  if (empieza([0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (empieza([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  // RIFF????WEBP
  if (empieza([0x52, 0x49, 0x46, 0x46]) && empieza([0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  return null;
}

export const EXTENSION_FOTO: Readonly<Record<TipoFotoReporte, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** Ficha del reporte en el panel (destino de la notificación). */
export const enlaceReporte = (id: string) => `/admin/reportes/${id}`;

/** Lo que la notificación puede decir: nunca la descripción ni la foto. */
export function valoresNotificacion(r: Pick<ReporteRegistro, 'consecutivo' | 'tipo' | 'categoria' | 'lugar'>): ValoresEvento {
  return { consecutivo: r.consecutivo, tipo: TEXTO_TIPO_REPORTE[r.tipo], categoria: r.categoria, lugar: r.lugar };
}

/** Vista de quien reportó: la acción correctiva solo cuando el reporte quedó cerrado; nunca comentarios internos. */
export function aMiReporte(r: ReporteRegistro): MiReporte {
  return {
    id: r.id,
    consecutivo: r.consecutivo,
    tipo: r.tipo,
    categoria: r.categoria,
    lugar: r.lugar,
    estado: r.estado,
    creadoEn: r.createdAt,
    actualizadoEn: r.updatedAt,
    tieneFoto: r.fotoPath !== null,
    accionCorrectiva: r.estado === 'cerrado' ? r.accionCorrectiva : null,
  };
}

export function aFilaReporte(r: ReporteConPersona, hoy: string): ReporteFila {
  return {
    id: r.id,
    consecutivo: r.consecutivo,
    tipo: r.tipo,
    categoria: r.categoria,
    lugar: r.lugar,
    sede: r.sede,
    estado: r.estado,
    persona: { id: r.persona.id, nombre: r.persona.nombre, tipo: r.persona.tipo },
    responsable: r.responsable,
    fechaCompromiso: r.fechaCompromiso,
    vencido: reporteVencido(r, hoy),
    tieneFoto: r.fotoPath !== null,
    creadoEn: r.createdAt,
    actualizadoEn: r.updatedAt,
  };
}

/** Evento del historial sin reporte, empresa ni admin (los pone el caso de uso). */
export type EventoPlaneado = Pick<NuevoEventoReporte, 'tipo' | 'comentario' | 'antes' | 'despues'>;

export interface PlanCambio {
  readonly cambios: CambiosReporte;
  readonly eventos: readonly EventoPlaneado[];
}

type CamposGestion = Omit<CambiosReporte, 'cerradoEn'>;

const cambia = <T>(nuevo: T | undefined, actual: T): nuevo is T => nuevo !== undefined && nuevo !== actual;

/** Campos que de verdad cambian (los iguales al valor actual se ignoran). */
function camposCambiados(actual: ReporteRegistro, cambio: ActualizacionReporte): CamposGestion {
  return {
    ...(cambia(cambio.estado, actual.estado) ? { estado: cambio.estado } : {}),
    ...(cambia(cambio.responsableAdminId, actual.responsableAdminId) ? { responsableAdminId: cambio.responsableAdminId } : {}),
    ...(cambia(cambio.accionCorrectiva, actual.accionCorrectiva) ? { accionCorrectiva: cambio.accionCorrectiva } : {}),
    ...(cambia(cambio.fechaCompromiso, actual.fechaCompromiso) ? { fechaCompromiso: cambio.fechaCompromiso } : {}),
  };
}

const nombreResponsable = (r: ResponsableReporte | null | undefined) => r?.nombre ?? r?.email ?? null;

/**
 * Un evento por tipo de cambio; el comentario va con el cambio de estado o, si no hay, en su propio evento. La
 * asignación guarda el nombre del responsable (el historial se lee igual aunque ese admin ya no exista).
 */
function eventosDe(
  actual: ReporteConPersona,
  campos: CamposGestion,
  comentario: string | null,
  responsables: readonly ResponsableReporte[],
): EventoPlaneado[] {
  const eventos: EventoPlaneado[] = [];
  if (campos.estado !== undefined) {
    eventos.push({ tipo: 'estado', comentario, antes: { estado: actual.estado }, despues: { estado: campos.estado } });
  }
  if (campos.responsableAdminId !== undefined) {
    eventos.push({
      tipo: 'asignacion',
      comentario: null,
      antes: { responsable: nombreResponsable(actual.responsable) },
      despues: { responsable: nombreResponsable(responsables.find((r) => r.id === campos.responsableAdminId)) },
    });
  }
  const gestion = (['accionCorrectiva', 'fechaCompromiso'] as const).filter((c) => campos[c] !== undefined);
  if (gestion.length > 0) {
    eventos.push({
      tipo: 'gestion',
      comentario: null,
      antes: Object.fromEntries(gestion.map((c) => [c, actual[c]])),
      despues: Object.fromEntries(gestion.map((c) => [c, campos[c] ?? null])),
    });
  }
  if (comentario && campos.estado === undefined) eventos.push({ tipo: 'comentario', comentario, antes: null, despues: null });
  return eventos;
}

/**
 * Valida el cambio con las reglas compartidas (transición, cerrar con acción correctiva, descartar o reabrir con
 * comentario) y el responsable nuevo (un sst activo), y arma los cambios y los eventos del historial. `cerradoEn` se
 * fija al cerrar y se borra al reabrir.
 */
export function planearCambio(
  actual: ReporteConPersona,
  cambio: ActualizacionReporte,
  responsables: readonly ResponsableReporte[],
  ahoraIso: string,
): Result<PlanCambio, ErrorConflicto | ErrorValidacion> {
  const [primero] = erroresCambioReporte(actual, cambio);
  if (primero) return err(erroresReportes.cambioInvalido(primero.codigo, primero.mensaje));
  const campos = camposCambiados(actual, cambio);
  const asignado = campos.responsableAdminId;
  if (asignado && !responsables.some((r) => r.id === asignado)) return err(erroresReportes.responsableInvalido());
  const eventos = eventosDe(actual, campos, cambio.comentario ?? null, responsables);
  if (eventos.length === 0) return err(erroresReportes.cambioInvalido('sin_cambios', 'No hay cambios para guardar.'));
  const cierre = campos.estado === undefined ? {} : { cerradoEn: campos.estado === 'cerrado' ? ahoraIso : null };
  return ok({ cambios: { ...campos, ...cierre }, eventos });
}
