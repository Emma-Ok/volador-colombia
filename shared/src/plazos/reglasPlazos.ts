/**
 * Recordatorios y vencimiento del certificado (0032) y plazo para completar la capacitación (0033). Sin zod: se usan
 * también en el navegador (`@volador/shared/reglas` los reexporta).
 */

/** Rangos de los plazos (los mismos `check` de la base). */
export const LIMITES_PLAZOS = {
  diasSinAvance: { min: 1, max: 90 },
  repetirCadaDias: { min: 1, max: 90 },
  vigenciaMeses: { min: 1, max: 60 },
  avisoVencimientoDias: { min: 1, max: 180 },
} as const;

export const PLAZOS_POR_DEFECTO = {
  diasSinAvance: 7,
  repetirCadaDias: 7,
  vigenciaMeses: 12,
  avisoVencimientoDias: 30,
  refirmarFormatos: true,
} as const;

/** Avisos de la bandeja del trabajador. */
export const EVENTOS_AVISO = [
  'recordatorio_pendientes',
  'certificado_por_vencer',
  'certificado_vencido',
  'plazo_por_vencer',
  'plazo_vencido',
  // Documentos que se exigen desde la 0036 a quien ya tenía los suyos aprobados.
  'documentos_nuevos',
  // Vacunas por dosis (0037).
  'vacuna_atrasada',
  'vacuna_dosis_rechazada',
] as const;
export type EventoAviso = (typeof EVENTOS_AVISO)[number];

/** Avisos que muestra la bandeja del trabajador (los más recientes). */
export const LIMITE_AVISOS = 50;

// ── Plazo para completar la capacitación (0033) ──────────────────────────────────────────────────────────────

/** Rangos (los mismos `check` de `empresa_ajustes`). `null` en los días = sin plazo. */
export const LIMITES_PLAZO_CAPACITACION = {
  diasParaCompletar: { min: 1, max: 365 },
  avisoDiasAntes: { min: 1, max: 30 },
} as const;

export const PLAZO_CAPACITACION_POR_DEFECTO = { diasParaCompletar: null, avisoDiasAntes: 3 } as const;

/** Estado del plazo de una persona. `completado` gana sobre todo (terminar después del plazo está permitido). */
export const ESTADOS_PLAZO = ['sin_plazo', 'en_tiempo', 'por_vencer', 'vencido', 'completado'] as const;
export type EstadoPlazoId = (typeof ESTADOS_PLAZO)[number];
