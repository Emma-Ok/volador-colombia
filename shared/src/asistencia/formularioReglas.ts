/**
 * Reglas del registro de asistencia, sin zod (las usan el navegador y el servidor): calificar, validar cada campo,
 * reemplazar `{proyecto}` y quitar las claves antes de enviar el formulario a la persona.
 */
import { omitir } from '../utilidades.ts';
import type {
  CampoFormulario,
  CampoPrecargado,
  CampoPublico,
  FormularioAsistencia,
  FormularioPublico,
  RespuestaAsistencia,
  ResultadoAsistencia,
} from './formulario.ts';

/** Datos del pre-registro que la persona completa una sola vez si le faltan (nombre y documento siempre están). */
export const PRECARGADOS_EDITABLES = ['empresa', 'cargo', 'correo'] as const satisfies readonly CampoPrecargado[];
export type PrecargadoEditable = (typeof PRECARGADOS_EDITABLES)[number];

export const LIMITES_ASISTENCIA = { proyecto: 80, empresa: 120, cargo: 120, correo: 254, maxCampos: 60 } as const;

/** Rutas de la API (aparte de `reglas.ts`, que está en su límite de líneas). `api`: base del recorrido (`/api/sst`). */
export const API_ASISTENCIA = {
  /** GET y POST del formulario de un módulo (id de la actividad). */
  modulo: (api: string, actividadId: string) => `${api}/modulos/${encodeURIComponent(actividadId)}/asistencia`,
  /** Solo rol sst, auditado. */
  dePersona: (personaId: string) => `/api/admin/personas/${encodeURIComponent(personaId)}/asistencias`,
  /** GET y PATCH (correo, cargo y empresa de origen). Solo rol sst, auditado. */
  preregistro: (personaId: string) => `/api/admin/personas/${encodeURIComponent(personaId)}/preregistro`,
  /** Solo rol sst, auditado. El id es el del curso: el mismo módulo en todas las versiones. */
  csv: (cursoId: string, desde: string, hasta: string) =>
    `/api/admin/modulos/${encodeURIComponent(cursoId)}/asistencias.csv?desde=${encodeURIComponent(desde)}&hasta=${encodeURIComponent(hasta)}`,
  empresas: '/api/admin/empresas-origen',
  empresa: (id: string) => `/api/admin/empresas-origen/${encodeURIComponent(id)}`,
  /** PUT del formulario de un módulo del borrador (rol sst). */
  formulario: (audiencia: string, actividadId: string) =>
    `/api/admin/contenido/programas/${audiencia}/borrador/actividades/${encodeURIComponent(actividadId)}/formulario-asistencia`,
} as const;

/** Puntos de un campo que se califica; `null` si no lleva respuesta correcta. */
export function puntosDeCampo(campo: CampoFormulario): number | null {
  return campo.tipo === 'opcion_unica' && campo.correcta !== undefined ? (campo.puntos ?? 1) : null;
}

/**
 * Puntaje 0–100 (puntos acertados sobre posibles, redondeado) y alertas para reforzar: las preguntas falladas y las
 * respuestas marcadas en `alertaSi`. Sin `calificacion`, puntaje y aprobado son `null` (las alertas salen igual).
 */
export function calificarAsistencia(formulario: FormularioAsistencia, respuestas: RespuestaAsistencia): ResultadoAsistencia {
  let posibles = 0;
  let acertados = 0;
  const alertas: string[] = [];
  for (const campo of formulario.campos) {
    const valor = respuestas[campo.id];
    const puntos = puntosDeCampo(campo);
    if (puntos !== null && campo.tipo === 'opcion_unica') {
      posibles += puntos;
      if (valor === campo.correcta) acertados += puntos;
      else alertas.push(`Por reforzar: ${campo.etiqueta}`);
    }
    if (campo.tipo === 'si_no' && typeof valor === 'string' && campo.alertaSi.includes(valor)) alertas.push(`${campo.etiqueta}: ${valor}`);
  }
  if (!formulario.calificacion) return { puntaje: null, aprobado: null, alertas };
  const puntaje = posibles > 0 ? Math.round((acertados / posibles) * 100) : 0;
  return { puntaje, aprobado: puntaje >= formulario.calificacion.notaMinima, alertas };
}

/** ¿Cuenta como asistencia? Solo un formulario bloqueante sin aprobar deja el módulo pendiente. */
export function asistenciaValida(formulario: Pick<FormularioAsistencia, 'calificacion'>, resultado: ResultadoAsistencia): boolean {
  return !formulario.calificacion?.bloqueante || resultado.aprobado === true;
}

export function interpolarProyecto(texto: string, proyecto: string): string {
  return texto.replaceAll('{proyecto}', () => proyecto);
}

function interpolarCampo(campo: CampoFormulario, t: (texto: string) => string): CampoFormulario {
  const base = { etiqueta: t(campo.etiqueta), ...(campo.ayuda === undefined ? {} : { ayuda: t(campo.ayuda) }) };
  switch (campo.tipo) {
    case 'opcion_unica':
      return {
        ...campo,
        ...base,
        opciones: campo.opciones.map(t),
        ...(campo.correcta === undefined ? {} : { correcta: t(campo.correcta) }),
      };
    case 'casillas':
      return { ...campo, ...base, opciones: campo.opciones.map(t) };
    case 'aceptacion':
      return { ...campo, ...base, texto: t(campo.texto) };
    default:
      return { ...campo, ...base };
  }
}

/** Todos los textos con el nombre del proyecto (las opciones y su correcta a la vez: se siguen comparando igual). */
export function interpolarFormulario(formulario: FormularioAsistencia, proyecto: string): FormularioAsistencia {
  const t = (texto: string) => interpolarProyecto(texto, proyecto);
  return {
    ...formulario,
    titulo: t(formulario.titulo),
    ...(formulario.descripcion === undefined ? {} : { descripcion: t(formulario.descripcion) }),
    campos: formulario.campos.map((c) => interpolarCampo(c, t)),
  };
}

function campoPublico(campo: CampoFormulario): CampoPublico {
  if (campo.tipo === 'opcion_unica') return omitir(campo, 'correcta', 'puntos');
  if (campo.tipo === 'si_no') return omitir(campo, 'alertaSi');
  return campo;
}

/** Lo que ve la persona: sin las respuestas correctas, los puntos ni qué respuestas avisan a SST. */
export function aFormularioPublico(formulario: FormularioAsistencia): FormularioPublico {
  return { ...formulario, campos: formulario.campos.map(campoPublico) };
}

function esFechaReal(texto: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const fecha = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().startsWith(texto);
}

const SIN_RESPUESTA = 'Responde este campo.';
const OPCION_INVALIDA = 'Elige una de las opciones.';

type CampoPorLlenar = Exclude<CampoPublico, { tipo: 'precargado' }>;

function errorCasillas(campo: Extract<CampoPublico, { tipo: 'casillas' }>, valor: unknown): string | null {
  const marcadas: readonly unknown[] = Array.isArray(valor) ? valor : [];
  if (marcadas.some((m) => !campo.opciones.some((o) => o === m))) return OPCION_INVALIDA;
  if (campo.todasObligatorias) return campo.opciones.every((o) => marcadas.includes(o)) ? null : 'Marca todas las casillas.';
  return campo.obligatorio && marcadas.length === 0 ? 'Marca al menos una casilla.' : null;
}

function errorDeCampo(campo: CampoPorLlenar, valor: unknown): string | null {
  if (campo.tipo === 'casillas') return errorCasillas(campo, valor);
  if (campo.tipo === 'aceptacion') return campo.obligatorio && valor !== true ? 'Debes aceptar para continuar.' : null;
  if (valor === undefined || valor === '') return campo.obligatorio ? SIN_RESPUESTA : null;
  if (campo.tipo === 'fecha') return typeof valor === 'string' && esFechaReal(valor) ? null : 'Escribe una fecha válida.';
  return campo.opciones.some((o) => o === valor) ? null : OPCION_INVALIDA;
}

/** Error de cada campo que no cumple (vacío = se puede enviar). Los precargados no se miran: los pone el servidor. */
export function erroresDeAsistencia(
  formulario: Pick<FormularioPublico, 'campos'>,
  respuestas: RespuestaAsistencia,
): Readonly<Record<string, string>> {
  const errores: Record<string, string> = {};
  for (const campo of formulario.campos) {
    if (campo.tipo === 'precargado') continue;
    const error = errorDeCampo(campo, respuestas[campo.id]);
    if (error) errores[campo.id] = error;
  }
  return errores;
}

/** Solo lo que pide el formulario y con su tipo: lo demás (precargados incluidos) que mande el cliente se ignora. */
export function soloRespuestasDelFormulario(formulario: FormularioAsistencia, respuestas: RespuestaAsistencia): RespuestaAsistencia {
  const limpias: RespuestaAsistencia = {};
  for (const campo of formulario.campos) {
    const valor = respuestas[campo.id];
    if (campo.tipo === 'precargado' || valor === undefined || valor === '') continue;
    if (campo.tipo === 'aceptacion') limpias[campo.id] = valor === true;
    else if (campo.tipo === 'casillas') limpias[campo.id] = campo.opciones.filter((o) => Array.isArray(valor) && valor.includes(o));
    else limpias[campo.id] = valor;
  }
  return limpias;
}

/** Respuesta en texto (ficha de la persona y CSV). */
export function textoRespuesta(valor: RespuestaAsistencia[string] | undefined): string {
  if (valor === undefined) return '';
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  return Array.isArray(valor) ? valor.join(', ') : valor;
}

/** Datos del pre-registro que pide el formulario y la persona no tiene: se le piden una sola vez. */
export function precargadosFaltantes(
  formulario: Pick<FormularioPublico, 'campos'>,
  datos: Readonly<Record<PrecargadoEditable, string | null>>,
): PrecargadoEditable[] {
  return PRECARGADOS_EDITABLES.filter(
    (clave) => !datos[clave]?.trim() && formulario.campos.some((c) => c.tipo === 'precargado' && c.campo === clave),
  );
}
