/**
 * Categorías de las notificaciones del panel, sin zod (las usan el navegador y el servidor): un solo lugar que
 * agrupa los eventos. El esquema zod está en `./categorias.ts`.
 */
import { EVENTOS_NOTIFICACION, EVENTOS_SISTEMA } from '../notificacionesReglas.ts';

export const CATEGORIAS_NOTIFICACION = ['reportes', 'capacitacion', 'certificados', 'contratistas', 'otras'] as const;
export type CategoriaNotificacionValor = (typeof CATEGORIAS_NOTIFICACION)[number];

type EventoConocido = (typeof EVENTOS_NOTIFICACION)[number] | (typeof EVENTOS_SISTEMA)[number];

/** Cada evento en su categoría. `satisfies` obliga a clasificar un evento nuevo (si no, no compila). */
const CATEGORIA_DE_EVENTO = {
  reporte_condicion_nuevo: 'reportes',
  reporte_riesgo_nuevo: 'reportes',
  evaluacion_reprobada_max_intentos: 'capacitacion',
  formato_firmado: 'capacitacion',
  induccion_completada: 'capacitacion',
  inscripcion_estancada: 'capacitacion',
  asistencia_refuerzo: 'capacitacion',
  certificado_emitido: 'certificados',
  certificado_por_vencer: 'certificados',
  certificado_vencido: 'certificados',
  certificado_sin_imagen: 'certificados',
  aptitud_medica_restriccion: 'contratistas',
} as const satisfies Record<EventoConocido, Exclude<CategoriaNotificacionValor, 'otras'>>;

const esEventoConocido = (evento: string): evento is EventoConocido => Object.hasOwn(CATEGORIA_DE_EVENTO, evento);

/** Categoría de un evento; uno desconocido (p. ej. de una versión más nueva) cae en `otras`. */
export function categoriaDe(tipoEvento: string): CategoriaNotificacionValor {
  return esEventoConocido(tipoEvento) ? CATEGORIA_DE_EVENTO[tipoEvento] : 'otras';
}

/** Eventos de una categoría (`otras` no tiene ninguno conocido: se filtra por exclusión). */
export function eventosDeCategoria(categoria: CategoriaNotificacionValor): readonly EventoConocido[] {
  return Object.keys(CATEGORIA_DE_EVENTO)
    .filter(esEventoConocido)
    .filter((e) => CATEGORIA_DE_EVENTO[e] === categoria);
}

/** Todos los eventos clasificados (para filtrar `otras` = ninguno de estos). */
export const EVENTOS_CLASIFICADOS: readonly EventoConocido[] = Object.keys(CATEGORIA_DE_EVENTO).filter(esEventoConocido);

export const esCategoriaNotificacion = (v: unknown): v is CategoriaNotificacionValor =>
  typeof v === 'string' && (CATEGORIAS_NOTIFICACION as readonly string[]).includes(v);
