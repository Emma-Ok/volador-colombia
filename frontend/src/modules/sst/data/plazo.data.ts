/** Aviso del plazo de la capacitación en el recorrido (0033): banner fijo y recordatorio una vez al día. */
export const plazoContent = {
  porVencer: {
    varios: 'Te quedan {n} días para terminar tu capacitación (fecha límite {fecha})',
    uno: 'Te queda 1 día para terminar tu capacitación (fecha límite {fecha})',
    hoy: 'Hoy es el último día para terminar tu capacitación (fecha límite {fecha})',
  },
  vencido: 'Tu plazo venció el {fecha}. Termínala lo antes posible',
  modal: {
    titlePorVencer: 'Tu capacitación está por vencer',
    titleVencido: 'Tu plazo para la capacitación venció',
    nota: 'Puedes seguir avanzando: nada se bloquea.',
    continuar: 'Continuar capacitación',
  },
} as const;
export type PlazoTexts = typeof plazoContent;
