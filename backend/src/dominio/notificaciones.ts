import { LIMITES_NOTIFICACION, SEDE_SIN_REGISTRAR, diasEstancada, renderizarPlantilla, type VariablePlantilla } from '@volador/shared';
import type { AdminActivo, NotificacionNueva, PersonaNotificable, ReglaRegistro } from '../puertos/notificaciones.ts';

/**
 * Lo que el evento aporta, además de la persona: curso, programa o formato, o los datos del reporte de condición
 * (consecutivo, tipo, categoría y lugar). Nunca respuestas, descripciones ni datos de salud.
 */
export type ValoresEvento = Partial<
  Pick<Record<VariablePlantilla, string>, 'curso' | 'programa' | 'formato' | 'consecutivo' | 'tipo' | 'categoria' | 'lugar'>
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
const sinPuntoFinal = (texto: string) => texto.trim().replace(/[.\s]+$/u, '');

/** Variables de la plantilla para esta persona y este evento. */
export function valoresPlantilla(
  persona: Pick<PersonaNotificable, 'nombre' | 'sede'>,
  valores: ValoresEvento,
  parametros: ReglaRegistro['parametros'],
): Partial<Record<VariablePlantilla, string>> {
  const sede = persona.sede?.trim();
  const limpios = Object.fromEntries(Object.entries(valores).map(([k, v]) => [k, sinPuntoFinal(v)]));
  return {
    ...limpios,
    nombre: persona.nombre,
    sede: sede ? sede : SEDE_SIN_REGISTRAR,
    dias: String(diasEstancada(parametros)),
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
  }));
}
