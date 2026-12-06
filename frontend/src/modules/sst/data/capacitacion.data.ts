import type { CapacitacionContent } from '@modules/sst/domain/types';

/**
 * Capacitación obligatoria del trabajador: ingreso con cédula + código de empresa y video con seguimiento.
 * Los cursos (título, video, duración, % mínimo) viven en la base de datos; aquí solo los textos de la interfaz.
 * QR para un frente de obra: `/sst/capacitacion/ingresar?empresa=<CODIGO>`.
 */
export const capacitacionContent = {
  routes: {
    ingresar: '/sst/capacitacion/ingresar',
    inicio: '/sst/capacitacion',
    cursoBase: '/sst/capacitacion',
  },
  steps: [
    { id: 'video', title: 'Video' },
    { id: 'evaluacion', title: 'Evaluación' },
    { id: 'peligros', title: 'Identificación de peligros' },
    { id: 'certificado', title: 'Certificado' },
  ],
  login: {
    title: 'Ingresa a tu capacitación',
    intro: 'Usa tu número de cédula y el código de tu empresa. No necesitas contraseña.',
    cedulaLabel: 'Número de cédula',
    cedulaHint: 'Solo números, sin puntos.',
    codigoLabel: 'Código de la empresa',
    codigoHint: 'Te lo da el responsable SST o viene en el código QR.',
    codigoFromQr: 'Código de empresa {codigo}, tomado del código QR.',
    submit: 'Ingresar',
    submitting: 'Ingresando…',
    networkError: 'No hay conexión con el servidor. Revisa tu señal e intenta de nuevo.',
    help: 'Si no puedes ingresar, busca al responsable SST de tu frente de trabajo.',
  },
  player: {
    stepperLabel: 'Pasos de la capacitación',
    stepCounter: 'Paso {n} de {total}',
    stepStates: {
      done: 'completado',
      current: 'paso actual',
      available: 'disponible',
      locked: 'bloqueado',
    },
    play: 'Reproducir',
    pause: 'Pausar',
    fullscreen: 'Pantalla completa',
    exitFullscreen: 'Salir de pantalla completa',
    watchedOverlay: '{porcentaje}% visto',
    progressLabel: 'Progreso del video',
    minimumHint: 'Mínimo {minimo}% para continuar',
    completedHint: 'Video completado',
    continueCta: 'Continuar: {paso}',
    seekBlocked: 'Para avanzar, mira el video sin adelantar.',
    videoError: 'El video no cargó. Revisa tu señal y vuelve a intentarlo.',
    sessionExpired: 'Tu sesión terminó. Vuelve a ingresar con tu cédula.',
    syncError: 'Sin conexión: tu avance se guardará cuando vuelva la señal.',
    greeting: 'Hola, {nombre}',
    logout: 'Salir',
  },
  evaluacionPlaceholder: {
    title: 'Evaluación',
    message: 'Próximamente. Ya completaste el video: cuando la evaluación esté publicada la encontrarás aquí.',
    back: 'Volver al video',
  },
  notFound: {
    title: 'Capacitación no encontrada',
    message: 'Esta capacitación no existe o ya no está activa. Pide el enlace correcto al responsable SST.',
  },
  noCourses: {
    title: 'No tienes capacitaciones pendientes',
    message: 'Tu empresa aún no tiene capacitaciones activas. Consulta al responsable SST.',
  },
  apiUnavailable: {
    title: 'No pudimos cargar la capacitación',
    message: 'El servicio no respondió. Revisa tu señal e intenta de nuevo en unos segundos.',
    retry: 'Reintentar',
  },
} as const satisfies CapacitacionContent;
