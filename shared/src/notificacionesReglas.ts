/**
 * Reglas de las notificaciones del panel, sin zod (las usan el navegador y el servidor): eventos, variables que
 * admite cada plantilla, validación y render.
 *
 * Privacidad: las variables son solo la persona (nombre), lo que hizo (curso, programa o formato), su sede, en la
 * inscripción estancada los días y, en el reporte de condición, su consecutivo, tipo, categoría y lugar (nunca la
 * descripción) o, en los vencimientos, la fecha del certificado. Nunca datos de salud ni respuestas del trabajador.
 */

import type { CategoriaNotificacionValor } from './notificaciones/categoriasReglas.ts';

export const EVENTOS_NOTIFICACION = [
  'reporte_riesgo_nuevo',
  'evaluacion_reprobada_max_intentos',
  'certificado_emitido',
  'formato_firmado',
  'inscripcion_estancada',
  'reporte_condicion_nuevo',
  'certificado_por_vencer',
  'certificado_vencido',
  'induccion_completada',
] as const;
export type EventoNotificacion = (typeof EVENTOS_NOTIFICACION)[number];

/**
 * Avisos del sistema: no tienen regla, así que no se pueden apagar ni bajar de prioridad.
 * `certificado_sin_imagen`: un certificado salió sin el logo o sin alguna firma.
 * `asistencia_refuerzo`: alguien falló preguntas o marcó una respuesta de alerta en el registro de asistencia.
 * `aptitud_medica_restriccion`: un soporte de aptitud médica que no se puede aprobar (el texto no dice el concepto).
 */
export const EVENTOS_SISTEMA = ['certificado_sin_imagen', 'asistencia_refuerzo', 'aptitud_medica_restriccion'] as const;
export type EventoSistema = (typeof EVENTOS_SISTEMA)[number];

export const PRIORIDADES_NOTIFICACION = ['alta', 'media', 'baja'] as const;
export type PrioridadNotificacion = (typeof PRIORIDADES_NOTIFICACION)[number];

/** `todos_sst`: los admins activos con rol sst de la empresa; `especificos`: los elegidos en la regla. */
export const DESTINATARIOS_NOTIFICACION = ['todos_sst', 'especificos'] as const;
export type DestinatariosNotificacion = (typeof DESTINATARIOS_NOTIFICACION)[number];

export const VARIABLES_PLANTILLA = [
  'nombre',
  'sede',
  'curso',
  'programa',
  'formato',
  'dias',
  'consecutivo',
  'tipo',
  'categoria',
  'lugar',
  'vence',
  'codigo',
] as const;
export type VariablePlantilla = (typeof VARIABLES_PLANTILLA)[number];

/** Variables que puede usar cada evento (las que el servidor sabe llenar en ese momento). */
export const VARIABLES_POR_EVENTO: Readonly<Record<EventoNotificacion, readonly VariablePlantilla[]>> = {
  reporte_riesgo_nuevo: ['nombre', 'sede', 'curso'],
  evaluacion_reprobada_max_intentos: ['nombre', 'sede', 'curso'],
  certificado_emitido: ['nombre', 'sede', 'programa'],
  formato_firmado: ['nombre', 'sede', 'formato'],
  inscripcion_estancada: ['nombre', 'sede', 'programa', 'dias'],
  reporte_condicion_nuevo: ['consecutivo', 'tipo', 'categoria', 'lugar', 'nombre'],
  certificado_por_vencer: ['nombre', 'sede', 'programa', 'vence'],
  certificado_vencido: ['nombre', 'sede', 'programa', 'vence'],
  induccion_completada: ['nombre', 'sede', 'codigo'],
};

/** Valores de ejemplo de la vista previa del panel (ficticios). */
export const EJEMPLO_VARIABLES: Readonly<Record<VariablePlantilla, string>> = {
  nombre: 'Laura Gómez',
  sede: 'Sede Bogotá',
  curso: 'Inducción y reinducción SG-SST',
  programa: 'Inducción SG-SST · Proyecto Cobrasco',
  formato: 'Entrega de elementos de protección personal',
  dias: '7',
  consecutivo: 'RCI-0042',
  tipo: 'condición insegura',
  categoria: 'Eléctrico',
  lugar: 'Bodega de materiales, frente 3',
  vence: '05/12/2027',
  codigo: 'IND-0042',
};

/** Texto de la sede cuando la persona no la tiene registrada. */
export const SEDE_SIN_REGISTRAR = 'sin sede registrada';

export const LIMITES_NOTIFICACION = {
  /** Plantillas (lo que escribe el responsable SST). */
  titulo: 120,
  mensaje: 500,
  /** Texto ya renderizado (las variables lo alargan): lo que admite la base. */
  tituloRenderizado: 300,
  mensajeRenderizado: 1000,
  /** Inscripción estancada: días sin avance. */
  diasMin: 1,
  diasMax: 90,
  diasPorDefecto: 7,
  /** Destinatarios específicos por regla. */
  maxDestinatarios: 50,
  /** Bandeja: por página y en el desplegable de la campana. */
  porPagina: 20,
  maxPorPagina: 50,
  enCampana: 10,
  /** Cada cuánto la campana vuelve a contar las no leídas. */
  sondeoSegundos: 60,
} as const;

/** `{variable}` de una plantilla (minúsculas y guion bajo). */
const PATRON_VARIABLE = /\{([^{}]*)\}/g;

export function esEventoNotificacion(valor: unknown): valor is EventoNotificacion {
  return typeof valor === 'string' && (EVENTOS_NOTIFICACION as readonly string[]).includes(valor);
}

export function esVariableDe(evento: EventoNotificacion, nombre: string): nombre is VariablePlantilla {
  return (VARIABLES_POR_EVENTO[evento] as readonly string[]).includes(nombre);
}

/** Nombres entre llaves de una plantilla, en orden y sin repetir. */
export function variablesDePlantilla(texto: string): string[] {
  const nombres = Array.from(texto.matchAll(PATRON_VARIABLE), (m) => (m[1] ?? '').trim());
  return [...new Set(nombres)];
}

/**
 * Errores de una plantilla para ese evento (vacío = válida): variables que el evento no admite y llaves sueltas.
 * Mensajes listos para mostrar.
 */
export function erroresPlantilla(evento: EventoNotificacion, texto: string): string[] {
  const errores: string[] = [];
  const desconocidas = variablesDePlantilla(texto).filter((v) => !esVariableDe(evento, v));
  if (desconocidas.length > 0) {
    const lista = desconocidas.map((v) => `{${v}}`).join(', ');
    const validas = VARIABLES_POR_EVENTO[evento].map((v) => `{${v}}`).join(', ');
    errores.push(`Variable no válida para este evento: ${lista}. Usa ${validas}.`);
  }
  const sinVariables = texto.replaceAll(PATRON_VARIABLE, '');
  if (sinVariables.includes('{') || sinVariables.includes('}')) errores.push('Hay una llave { o } sin cerrar.');
  return errores;
}

/** Recorta al máximo sin partir la última palabra cuando se puede (con "…"). */
function recortar(texto: string, maximo: number): string {
  if (texto.length <= maximo) return texto;
  const corte = texto.slice(0, maximo - 1);
  const espacio = corte.lastIndexOf(' ');
  return `${(espacio > maximo * 0.6 ? corte.slice(0, espacio) : corte).trimEnd()}…`;
}

/**
 * Reemplaza cada `{variable}` por su valor (las que falten quedan vacías), compacta los espacios y recorta a
 * `maximo` caracteres.
 */
export function renderizarPlantilla(texto: string, valores: Partial<Record<VariablePlantilla, string>>, maximo: number): string {
  const lleno = texto.replaceAll(PATRON_VARIABLE, (_, nombre: string) => {
    const clave = nombre.trim();
    return (VARIABLES_PLANTILLA as readonly string[]).includes(clave) ? (valores[clave as VariablePlantilla] ?? '') : '';
  });
  return recortar(lleno.replaceAll(/\s+/g, ' ').trim(), maximo);
}

/** Días de la inscripción estancada guardados en `parametros` (el valor por defecto si no es válido). */
export function diasEstancada(parametros: Readonly<Record<string, unknown>>): number {
  const dias = parametros['dias'];
  const valido =
    typeof dias === 'number' && Number.isInteger(dias) && dias >= LIMITES_NOTIFICACION.diasMin && dias <= LIMITES_NOTIFICACION.diasMax;
  return valido ? dias : LIMITES_NOTIFICACION.diasPorDefecto;
}

/** Filtros de la bandeja en la URL (todo opcional; ver `FiltrosNotificacionesSchema`). */
export interface FiltrosNotificacionesQuery {
  readonly noLeidas?: boolean | undefined;
  readonly prioridad?: PrioridadNotificacion | undefined;
  /** Tab de la bandeja (`reportes`, `capacitacion`…). */
  readonly categoria?: CategoriaNotificacionValor | undefined;
  readonly pagina?: number | undefined;
  readonly porPagina?: number | undefined;
}

/** `?noLeidas=1&prioridad=alta&pagina=2` (sin `URLSearchParams`: este paquete no carga los tipos del DOM). */
export function queryNotificaciones(filtros: FiltrosNotificacionesQuery): string {
  const pares: string[] = [];
  if (filtros.noLeidas) pares.push('noLeidas=1');
  if (filtros.prioridad) pares.push(`prioridad=${filtros.prioridad}`);
  if (filtros.categoria) pares.push(`categoria=${filtros.categoria}`);
  if (filtros.pagina && filtros.pagina > 1) pares.push(`pagina=${filtros.pagina}`);
  if (filtros.porPagina) pares.push(`porPagina=${filtros.porPagina}`);
  return pares.length > 0 ? `?${pares.join('&')}` : '';
}
