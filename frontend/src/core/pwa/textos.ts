/** Textos de la PWA (página sin conexión). Español, tuteo, como el resto del portal. */
export const textosOffline = {
  titulo: 'Sin conexión',
  mensaje: 'No hay señal en este momento. Cuando vuelva, toca "Reintentar" para seguir donde ibas.',
  reintentar: 'Reintentar',
} as const;

export type TextosOffline = typeof textosOffline;
