/** Textos del modo sin conexión del recorrido (cola de envíos y video). Español, tuteo. */
export const sinConexionContent = {
  sinRed: 'Sin conexión. Lo que envíes se guarda en este celular y sale solo cuando vuelva la señal.',
  /** `{n}`: envíos en la cola. */
  pendientes: '{n} pendiente de enviar',
  pendientesPlural: '{n} pendientes de enviar',
  enviando: 'Enviando lo pendiente…',
  reintentar: 'Enviar ahora',
  sinSesion: 'Tu sesión venció. Ingresa de nuevo para enviar lo pendiente.',
  ingresar: 'Ingresar',
  /** `{etiqueta}`: qué se envió. */
  enviado: 'Se envió: {etiqueta}',
  rechazado: 'No se pudo enviar {etiqueta}',
  /** Copia de lo rechazado, que sigue en el celular. */
  rechazadoGuardado: 'Sigue guardado en este celular. Corrígelo y envíalo otra vez, o quítalo si ya no lo necesitas.',
  reintentarUno: 'Reintentar',
  quitar: 'Quitar',
  quitarTitulo: '¿Quitar este envío?',
  quitarMensaje: 'Se borra de este celular: {etiqueta}. El servidor no lo recibió.',
  cancelar: 'Cancelar',
  /** Etiqueta de "Marcar como hecho" si no se encuentra el título de la actividad. */
  etiquetaActividad: 'Actividad marcada como hecha',
  encolado: 'Sin señal: quedó guardado y se enviará cuando vuelva la conexión.',
  noEncolado: 'Sin señal y no se pudo guardar en este celular. Inténtalo cuando vuelva la conexión.',
  /** Aviso del panel mientras su envío espera la red. */
  enCola: 'Pendiente de enviar: se enviará cuando vuelva la señal. No necesitas hacerlo de nuevo.',
  enColaEvaluacion: 'Tus respuestas quedaron guardadas. Se calificarán cuando vuelva la señal y aquí verás el resultado.',
  video: {
    titulo: 'Necesitas señal para ver este video',
    mensaje: 'El video no se guarda en el celular y no se puede adelantar. Cuando vuelva la conexión, sigue donde ibas.',
  },
} as const;

export type SinConexionContent = typeof sinConexionContent;
