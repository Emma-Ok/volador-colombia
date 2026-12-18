import { recortarFinal } from '@volador/shared/utilidades';
import {
  LIMITES_NOTIFICACION,
  SEDE_SIN_REGISTRAR,
  diasEstancada,
  listaImagenes,
  renderizarPlantilla,
  type ImagenEmpresa,
  type VariablePlantilla,
} from '@volador/shared';
import type { AdminActivo, NotificacionNueva, PersonaNotificable, ReglaRegistro } from '../puertos/notificaciones.ts';

/**
 * Lo que el evento aporta, además de la persona: curso, programa o formato, o los datos del reporte de condición
 * (consecutivo, tipo, categoría y lugar). Nunca respuestas, descripciones ni datos de salud.
 */
export type ValoresEvento = Partial<
  Pick<
    Record<VariablePlantilla, string>,
    'curso' | 'programa' | 'formato' | 'consecutivo' | 'tipo' | 'categoria' | 'lugar' | 'dias' | 'vence' | 'codigo'
  >
>;

/** Registro al que se refiere la notificación (p. ej. `certificado` + su id). */
export interface EntidadNotificacion {
  readonly tipo: string;
  readonly id: string;
}

/**
 * Destinatarios activos de la regla: con `todos_sst`, los admins de rol sst; con `especificos`, los elegidos que
 * siguen activos en la empresa (uno desactivado o de otra empresa se ignora).
 */
export function destinatariosDe(regla: Pick<ReglaRegistro, 'destinatarios' | 'adminsDestino'>, admins: readonly AdminActivo[]): string[] {
  if (regla.destinatarios === 'todos_sst') return admins.filter((a) => a.rol === 'sst').map((a) => a.id);
  const activos = new Set(admins.map((a) => a.id));
  return [...new Set(regla.adminsDestino)].filter((id) => activos.has(id));
}

/** Ficha del panel de la persona: contratistas en su revisión, el resto en la de trabajadores. */
export function enlaceDePersona(trabajadorId: string, tipo: string | null): string {
  return tipo === 'Contratista' ? `/admin/contratistas/${trabajadorId}` : `/admin/trabajadores/${trabajadorId}`;
}

/** Sin espacios ni puntos finales: la plantilla pone su propia puntuación ("Tu trabajo tiene riesgos." + "." ≠ ".."). */
const sinPuntoFinal = (texto: string) => recortarFinal(texto.trim(), (c) => /[.\s]/.test(c));

/** Variables de la plantilla para esta persona y este evento. */
export function valoresPlantilla(
  persona: Pick<PersonaNotificable, 'nombre' | 'sede'>,
  valores: ValoresEvento,
  parametros: ReglaRegistro['parametros'],
): Partial<Record<VariablePlantilla, string>> {
  const sede = persona.sede?.trim();
  const limpios = Object.fromEntries(Object.entries(valores).map(([k, v]) => [k, sinPuntoFinal(v)]));
  return {
    dias: String(diasEstancada(parametros)),
    ...limpios,
    nombre: persona.nombre,
    sede: sede ? sede : SEDE_SIN_REGISTRAR,
  };
}

/** Una fila por destinatario, con título y mensaje ya renderizados. */
export function construirNotificaciones(
  regla: ReglaRegistro,
  destinatarios: readonly string[],
  contexto: {
    readonly valores: Partial<Record<VariablePlantilla, string>>;
    readonly enlace: string | null;
    readonly entidad: EntidadNotificacion | null;
    /** Evita repetirla (única por admin). */
    readonly clave?: string;
  },
): NotificacionNueva[] {
  const titulo = renderizarPlantilla(regla.tituloPlantilla, contexto.valores, LIMITES_NOTIFICACION.tituloRenderizado);
  const mensaje = renderizarPlantilla(regla.mensajePlantilla, contexto.valores, LIMITES_NOTIFICACION.mensajeRenderizado);
  return destinatarios.map((adminId) => ({
    empresaId: regla.empresaId,
    adminId,
    reglaId: regla.id,
    evento: regla.evento,
    prioridad: regla.prioridad,
    titulo,
    mensaje,
    enlace: contexto.enlace,
    entidadTipo: contexto.entidad?.tipo ?? null,
    entidadId: contexto.entidad?.id ?? null,
    clave: contexto.clave,
  }));
}

/** Alguien falló preguntas o marcó una respuesta de alerta en el registro de asistencia (0034). */
export interface AvisoRefuerzo {
  readonly trabajadorId: string;
  readonly modulo: string;
  readonly asistenciaId: string;
  readonly clave: string;
}

/** Una por responsable SST activo: solo la persona y el módulo, nunca lo que respondió. */
export function construirAvisoRefuerzo(
  persona: Pick<PersonaNotificable, 'empresaId' | 'nombre' | 'tipo'>,
  admins: readonly AdminActivo[],
  { trabajadorId, modulo, asistenciaId, clave }: AvisoRefuerzo,
): NotificacionNueva[] {
  return admins
    .filter((a) => a.rol === 'sst')
    .map((a) => ({
      empresaId: persona.empresaId,
      adminId: a.id,
      reglaId: null,
      evento: 'asistencia_refuerzo',
      prioridad: 'media',
      titulo: `Refuerzo en capacitación: ${persona.nombre}`.slice(0, LIMITES_NOTIFICACION.tituloRenderizado),
      mensaje: `${persona.nombre} necesita refuerzo en ${modulo}. Revisa su registro de asistencia en la ficha.`.slice(
        0,
        LIMITES_NOTIFICACION.mensajeRenderizado,
      ),
      enlace: enlaceDePersona(trabajadorId, persona.tipo),
      entidadTipo: 'asistencia',
      entidadId: asistenciaId,
      clave,
    }));
}

/** Soporte de aptitud médica que no se puede aprobar (0036). */
export interface AvisoRestriccionMedica {
  readonly trabajadorId: string;
  readonly archivoId: string;
}

/** Una por responsable SST activo: dice que requiere revisión, nunca el concepto (dato de salud). */
export function construirAvisoRestriccionMedica(
  persona: Pick<PersonaNotificable, 'empresaId' | 'nombre' | 'tipo'>,
  admins: readonly AdminActivo[],
  { trabajadorId, archivoId }: AvisoRestriccionMedica,
): NotificacionNueva[] {
  return admins
    .filter((a) => a.rol === 'sst')
    .map((a) => ({
      empresaId: persona.empresaId,
      adminId: a.id,
      reglaId: null,
      evento: 'aptitud_medica_restriccion',
      prioridad: 'alta',
      titulo: `Requiere revisión: ${persona.nombre}`.slice(0, LIMITES_NOTIFICACION.tituloRenderizado),
      mensaje: `El soporte de aptitud médica laboral de ${persona.nombre} requiere revisión. Ábrelo en su ficha.`.slice(
        0,
        LIMITES_NOTIFICACION.mensajeRenderizado,
      ),
      enlace: enlaceDePersona(trabajadorId, persona.tipo),
      entidadTipo: 'soporte_contratista',
      entidadId: archivoId,
      clave: `aptitud_medica_restriccion:${archivoId}`,
    }));
}

/** Certificado que salió sin alguna imagen, y por qué. */
export interface AvisoSinImagen {
  readonly trabajadorId: string;
  readonly certificadoId: string;
  /** No estaban cargadas al emitirlo: ese certificado queda sin ellas. */
  readonly sinCargar: readonly ImagenEmpresa[];
  /** Estaban cargadas, pero el archivo no se pudo leer: el PDF se vuelve a intentar en cada descarga. */
  readonly noDisponibles: readonly ImagenEmpresa[];
}

export const RUTA_CONFIG_EMPRESA = '/admin/configuracion/empresa';

/** Una fila de prioridad alta por cada responsable SST activo. */
export function construirAvisoSinImagen(
  persona: Pick<PersonaNotificable, 'empresaId' | 'nombre'>,
  admins: readonly AdminActivo[],
  { certificadoId, sinCargar, noDisponibles }: AvisoSinImagen,
): NotificacionNueva[] {
  const partes = [
    sinCargar.length > 0 ? `Falta cargar: ${listaImagenes(sinCargar)}. Este certificado queda así; los siguientes saldrán completos.` : '',
    noDisponibles.length > 0 ? `No se pudo leer: ${listaImagenes(noDisponibles)}. Se intentará de nuevo al descargarlo.` : '',
  ];
  return admins
    .filter((a) => a.rol === 'sst')
    .map((a) => ({
      empresaId: persona.empresaId,
      adminId: a.id,
      reglaId: null,
      evento: 'certificado_sin_imagen',
      prioridad: 'alta',
      titulo: `Certificado incompleto: ${persona.nombre}`.slice(0, LIMITES_NOTIFICACION.tituloRenderizado),
      mensaje: partes.filter(Boolean).join(' '),
      enlace: RUTA_CONFIG_EMPRESA,
      entidadTipo: 'certificado',
      entidadId: certificadoId,
    }));
}
