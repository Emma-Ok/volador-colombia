/**
 * Reglas de los reportes de actos y condiciones inseguras, sin zod (las usan el navegador y el servidor): tipos,
 * estados, transiciones de la gestión, límites, vencimiento y filtros del panel.
 */

export const TIPOS_REPORTE = ['acto', 'condicion'] as const;
export type TipoReporte = (typeof TIPOS_REPORTE)[number];

export const ESTADOS_REPORTE = ['abierto', 'en_gestion', 'cerrado', 'descartado'] as const;
export type EstadoReporte = (typeof ESTADOS_REPORTE)[number];

/** `interno`: el formulario del portal; `externo`: la URL configurada (p. ej. el Google Form anterior). */
export const CANALES_REPORTE = ['interno', 'externo'] as const;
export type CanalReporte = (typeof CANALES_REPORTE)[number];

export const TIPOS_FOTO_REPORTE = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type TipoFotoReporte = (typeof TIPOS_FOTO_REPORTE)[number];

/** Rutas del portal (el QR apunta a `nuevo`, con `?empresa=CODIGO` para precargar el ingreso). */
export const RUTAS_REPORTE = { pagina: '/sst/reportes', nuevo: '/sst/reportes/nuevo' } as const;

/** Tipo en texto corrido (notificación y panel): "acto inseguro" / "condición insegura". */
export const TEXTO_TIPO_REPORTE: Readonly<Record<TipoReporte, string>> = {
  acto: 'acto inseguro',
  condicion: 'condición insegura',
};

/** Estado como lo leen quien reportó y el panel. */
export const TEXTO_ESTADO_REPORTE: Readonly<Record<EstadoReporte, string>> = {
  abierto: 'Abierto',
  en_gestion: 'En gestión',
  cerrado: 'Cerrado',
  descartado: 'Descartado',
};

export const LIMITES_REPORTE = {
  lugar: 200,
  sede: 120,
  descripcion: 1000,
  accionCorrectiva: 1000,
  comentario: 1000,
  categoriaNombre: 80,
  categoriaDescripcion: 300,
  maxCategorias: 50,
  urlCanal: 500,
  /** Foto: 5 MB, ya reducida en el celular si pesa más de 800 KB. */
  fotoMaxBytes: 5 * 1024 * 1024,
  porPagina: 20,
  maxPorPagina: 50,
  /** "Mis reportes": los más recientes. */
  misReportes: 50,
} as const;

/**
 * Transiciones permitidas de la gestión. Desde cerrado o descartado solo se reabre (a en gestión), con comentario.
 */
export const TRANSICIONES_REPORTE: Readonly<Record<EstadoReporte, readonly EstadoReporte[]>> = {
  abierto: ['en_gestion', 'cerrado', 'descartado'],
  en_gestion: ['cerrado', 'descartado'],
  cerrado: ['en_gestion'],
  descartado: ['en_gestion'],
};

export function esTipoReporte(valor: unknown): valor is TipoReporte {
  return typeof valor === 'string' && (TIPOS_REPORTE as readonly string[]).includes(valor);
}

export function esEstadoReporte(valor: unknown): valor is EstadoReporte {
  return typeof valor === 'string' && (ESTADOS_REPORTE as readonly string[]).includes(valor);
}

export function transicionPermitida(desde: EstadoReporte, hacia: EstadoReporte): boolean {
  return TRANSICIONES_REPORTE[desde].includes(hacia);
}

/** Volver a gestionar un reporte cerrado o descartado. */
export function esReapertura(desde: EstadoReporte, hacia: EstadoReporte): boolean {
  return (desde === 'cerrado' || desde === 'descartado') && hacia === 'en_gestion';
}

/** Lo que el responsable SST pide cambiar (todo opcional; `null` borra el valor). */
export interface CambioReporte {
  readonly estado?: EstadoReporte | undefined;
  readonly responsableAdminId?: string | null | undefined;
  readonly accionCorrectiva?: string | null | undefined;
  readonly fechaCompromiso?: string | null | undefined;
  readonly comentario?: string | null | undefined;
}

export type CodigoErrorReporte = 'transicion_invalida' | 'accion_correctiva_requerida' | 'comentario_requerido' | 'sin_cambios';

export interface ErrorCambioReporte {
  readonly codigo: CodigoErrorReporte;
  readonly mensaje: string;
}

const lleno = (texto: string | null | undefined): boolean => typeof texto === 'string' && texto.trim().length > 0;

/** Cerrar exige acción correctiva: la nueva o, si no viene en el cambio, la que ya tenía. */
function errorCierre(
  actual: { readonly accionCorrectiva: string | null },
  cambio: CambioReporte,
  hacia: EstadoReporte,
): ErrorCambioReporte | null {
  const accion = cambio.accionCorrectiva !== undefined ? cambio.accionCorrectiva : actual.accionCorrectiva;
  if (hacia !== 'cerrado' || lleno(accion)) return null;
  return { codigo: 'accion_correctiva_requerida', mensaje: 'Para cerrar el reporte escribe la acción correctiva.' };
}

/** Descartar y reabrir exigen un comentario con el motivo. */
function errorComentario(desde: EstadoReporte, hacia: EstadoReporte, comentario: string | null | undefined): ErrorCambioReporte | null {
  const pide = desde !== hacia && (hacia === 'descartado' || esReapertura(desde, hacia));
  if (!pide || lleno(comentario)) return null;
  const motivo = hacia === 'descartado' ? 'por qué se descarta' : 'por qué se reabre';
  return { codigo: 'comentario_requerido', mensaje: `Escribe un comentario con ${motivo} el reporte.` };
}

/**
 * Errores del cambio sobre el estado actual (vacío = válido), con mensajes listos para mostrar:
 * transición no permitida, cerrar sin acción correctiva (la nueva o la que ya tenía), descartar o reabrir sin
 * comentario, o un cambio vacío.
 */
export function erroresCambioReporte(
  actual: { readonly estado: EstadoReporte; readonly accionCorrectiva: string | null },
  cambio: CambioReporte,
): ErrorCambioReporte[] {
  if (Object.values(cambio).every((v) => v === undefined)) return [{ codigo: 'sin_cambios', mensaje: 'No hay cambios para guardar.' }];
  const hacia = cambio.estado ?? actual.estado;
  if (hacia !== actual.estado && !transicionPermitida(actual.estado, hacia)) {
    return [{ codigo: 'transicion_invalida', mensaje: 'Ese cambio de estado no está permitido para este reporte.' }];
  }
  return [errorCierre(actual, cambio, hacia), errorComentario(actual.estado, hacia, cambio.comentario)].filter(
    (e): e is ErrorCambioReporte => e !== null,
  );
}

/** Vencido: con fecha de compromiso anterior a `hoy` (Bogotá, `aaaa-mm-dd`) y aún abierto o en gestión. */
export function reporteVencido(reporte: { readonly estado: EstadoReporte; readonly fechaCompromiso: string | null }, hoy: string): boolean {
  const pendiente = reporte.estado === 'abierto' || reporte.estado === 'en_gestion';
  return pendiente && reporte.fechaCompromiso !== null && reporte.fechaCompromiso < hoy;
}

/** URL del canal externo: https, sin espacios y de longitud acotada. */
export function urlCanalValida(url: string): boolean {
  return url.length <= LIMITES_REPORTE.urlCanal && /^https:\/\/[^.\s/?#]+\.[^\s/?#]+(?:[/?#]\S*)?$/.test(url);
}

/** Filtros del listado del panel en la URL (todo opcional; ver `FiltrosReportesSchema`). */
export interface FiltrosReportesQuery {
  readonly estado?: EstadoReporte | undefined;
  readonly tipo?: TipoReporte | undefined;
  readonly categoriaId?: string | undefined;
  readonly sede?: string | undefined;
  readonly desde?: string | undefined;
  readonly hasta?: string | undefined;
  readonly vencidos?: boolean | undefined;
  readonly pagina?: number | undefined;
  readonly porPagina?: number | undefined;
}

/** Query string de los filtros (sin `URLSearchParams`: este paquete no carga los tipos del DOM). */
export function queryReportes(filtros: FiltrosReportesQuery): string {
  const pares: [string, string][] = [];
  if (filtros.estado) pares.push(['estado', filtros.estado]);
  if (filtros.tipo) pares.push(['tipo', filtros.tipo]);
  if (filtros.categoriaId) pares.push(['categoriaId', filtros.categoriaId]);
  if (filtros.sede) pares.push(['sede', filtros.sede]);
  if (filtros.desde) pares.push(['desde', filtros.desde]);
  if (filtros.hasta) pares.push(['hasta', filtros.hasta]);
  if (filtros.vencidos) pares.push(['vencidos', '1']);
  if (filtros.pagina && filtros.pagina > 1) pares.push(['pagina', String(filtros.pagina)]);
  if (filtros.porPagina) pares.push(['porPagina', String(filtros.porPagina)]);
  const qs = pares.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return qs ? `?${qs}` : '';
}
