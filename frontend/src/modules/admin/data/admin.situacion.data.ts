import { REGLAS_ADMIN } from '@volador/shared/reglas';

/** Textos de la situación de una persona (retirar, reactivar, cuenta de prueba): ficha y lista. */
export const situacionContent = {
  badges: { retirada: 'Retirada', prueba: 'Prueba' },
  tarjeta: {
    titleActiva: 'Situación',
    titleRetirada: 'Persona retirada',
    activa: 'Está activa: puede ingresar al portal y cuenta en el panel.',
    activaPrueba: 'Está activa y puede ingresar, pero es una cuenta de prueba: no cuenta en el panel.',
    retirada:
      'No puede ingresar al portal y no cuenta en el panel. Sus certificados, firmas, intentos y reportes se conservan. La ficha es de solo lectura.',
    fecha: 'Fecha de retiro',
    motivo: 'Motivo',
    por: 'Retirada por',
    retirar: 'Retirar',
    reactivar: 'Reactivar',
    pruebaTitle: 'Cuenta de prueba',
    pruebaHint: 'No cuenta en el panel, los reportes ni los archivos exportados, y no genera notificaciones.',
    prueba: { activa: 'Sí, es de prueba', inactiva: 'No' },
  },
  retirar: {
    title: '¿Retirar a {nombre}?',
    message:
      'Dejará de ingresar al portal y saldrá de la lista, las métricas y los archivos exportados. No se borra nada: sus certificados y registros se conservan y la puedes reactivar cuando quieras.',
    motivoLabel: 'Motivo del retiro',
    motivoHint: `Entre ${REGLAS_ADMIN.minMotivoRetiro} y ${REGLAS_ADMIN.maxMotivoRetiro} caracteres. Por ejemplo: terminó el contrato.`,
    cancel: 'Cancelar',
    confirm: 'Retirar',
  },
  reactivar: {
    title: '¿Reactivar a {nombre}?',
    message:
      'Podrá ingresar de nuevo con su cédula y seguirá la inducción donde la dejó. La fecha y el motivo de este retiro quedan en la auditoría.',
    cancel: 'Cancelar',
    confirm: 'Reactivar',
  },
  error: 'No pudimos guardar el cambio. Revisa tu conexión e intenta de nuevo.',
  lista: {
    label: 'Mostrar',
    activas: 'Activas',
    opciones: { retirados: 'Retiradas', prueba: 'De prueba' },
    /** "Retiro 05/12/2026 · Terminó el contrato". */
    retiro: 'Retiro {fecha} · {motivo}',
    vacio: { retirados: 'No hay personas retiradas.', prueba: 'No hay cuentas de prueba.' },
  },
} as const;
