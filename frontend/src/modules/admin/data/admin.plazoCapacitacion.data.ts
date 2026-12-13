/** Textos del plazo para completar la capacitación (0033): tarjeta de Plazos, ficha de la persona y resumen. */
export const plazoCapacitacionContent = {
  config: {
    title: 'Plazo para completar la capacitación',
    intro:
      'Días que tiene cada persona para terminar su programa desde que entra por primera vez. Nadie queda bloqueado: puede terminar después del plazo.',
    dias: { label: 'Días para completar', ayuda: 'Déjalo vacío para no poner plazo.', unidad: 'días' },
    aviso: { label: 'Avisar antes', ayuda: 'A la persona, en su portal (Mis avisos y un aviso al entrar).', unidad: 'días' },
    fijas:
      'La fecha límite se fija al inscribirse: si cambias los días, las personas ya inscritas conservan la suya. Puedes ampliarla desde la ficha de cada persona.',
    fueraDeRango: 'Escribe un número entre {min} y {max}.',
    avisoMayor: 'El aviso debe ser antes del plazo.',
    guardar: 'Guardar plazo',
    guardando: 'Guardando…',
    guardado: 'Plazo guardado.',
    aplicar: 'Aplicar plazo a las {n} personas pendientes sin fecha',
    aplicarUna: 'Aplicar plazo a la persona pendiente sin fecha',
    aplicarDialog: {
      title: 'Aplicar el plazo a las pendientes',
      message:
        'Las personas que ya empezaron y aún no terminan, y no tienen fecha límite, tendrán {dias} días desde hoy. Quienes ya tienen fecha no cambian.',
      confirm: 'Aplicar plazo',
      cancel: 'Cancelar',
    },
    aplicado: 'Plazo aplicado a {n} personas (fecha límite {fecha}).',
  },
  estados: {
    sin_plazo: 'Sin plazo',
    en_tiempo: 'En tiempo',
    por_vencer: 'Por vencer',
    vencido: 'Vencido',
    completado: 'Completada',
  },
  ficha: {
    title: 'Plazo de la capacitación',
    fechaLimite: 'Fecha límite',
    sinFecha: 'Sin fecha límite.',
    sinInscripcion: 'Aún no entra a su capacitación: el plazo empieza a contar cuando entre.',
    faltan: 'Faltan {n} días',
    faltaUno: 'Falta 1 día',
    hoy: 'Hoy es el último día',
    vencidoHace: 'Venció hace {n} días',
    vencidoAyer: 'Venció ayer',
    ampliar: 'Ampliar plazo',
    ampliarDialog: {
      title: 'Ampliar el plazo',
      message: 'Elige la nueva fecha límite. Debe ser posterior a hoy. El cambio queda en la auditoría.',
      label: 'Nueva fecha límite',
      confirm: 'Guardar fecha',
      cancel: 'Cancelar',
    },
  },
  resumen: {
    porVencer: 'Plazo por vencer',
    porVencerAyuda: 'Capacitaciones que vencen pronto',
    vencidos: 'Plazo vencido',
    vencidosAyuda: 'Capacitaciones sin terminar a tiempo',
  },
} as const;
export type PlazoCapacitacionTexts = typeof plazoCapacitacionContent;
