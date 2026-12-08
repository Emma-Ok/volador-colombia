/** Textos de la PWA (página sin conexión). Español, tuteo, como el resto del portal. */
export const textosOffline = {
  titulo: 'Sin conexión',
  mensaje: 'No hay señal en este momento. Cuando vuelva, toca "Reintentar" para seguir donde ibas.',
  reintentar: 'Reintentar',
  guardadasTitulo: 'Puedes abrir sin señal',
  guardadasIntro: 'Estas páginas de tu inducción quedaron guardadas en este celular:',
} as const;

export type TextosOffline = typeof textosOffline;
