/** Textos de la bandeja de la persona (`/sst/avisos` y `/contratistas/avisos`) y de su aviso dentro del recorrido. */
export const avisosContent = {
  title: 'Mis avisos',
  intro: 'Recordatorios de lo que tienes pendiente y del vencimiento de tu certificado.',
  volver: 'Volver a mi recorrido',
  vacio: 'No tienes avisos.',
  nuevo: 'Nuevo',
  abrir: 'Ir a mi recorrido',
  marcarLeido: 'Marcar como leído',
  leerTodos: 'Marcar todos como leídos',
  error: 'No pudimos guardar el cambio. Revisa tu conexión e intenta de nuevo.',
  sinLeerUno: 'Tienes 1 aviso sin leer',
  sinLeerVarios: 'Tienes {n} avisos sin leer',
  ver: 'Ver avisos',
} as const;
export type AvisosTexts = typeof avisosContent;
