/** Textos de `/admin/configuracion/plazos`: recordatorios, vigencia de los certificados y reinducción (solo rol sst). */
export const adminPlazosContent = {
  title: 'Recordatorios y vencimientos',
  intro:
    'Cada día a las 7:00 a. m. se revisa quién no avanza y qué certificados están por vencer. Los avisos salen en el portal de la persona y en las notificaciones del panel, sin correos.',
  volver: 'Volver al panel',
  soloSst: 'Solo el responsable SST puede ver y cambiar los plazos.',
  recordatorios: {
    title: 'Recordatorios de pendientes',
    intro: 'Para trabajadores y contratistas con actividades sin terminar.',
    enlace: 'Cambiar el texto y quién los recibe',
  },
  vencimiento: {
    title: 'Vencimiento del certificado',
    intro: 'Un cambio de vigencia aplica solo a los certificados nuevos: los ya emitidos conservan su fecha.',
    contratistas: 'La vigencia del certificado de ingreso de un contratista se elige al generarlo.',
  },
  reinduccion: {
    title: 'Reinducción',
    intro:
      'Al vencer el certificado, el trabajador empieza de nuevo: ve los videos y presenta la evaluación otra vez. El certificado anterior se conserva. Los contratistas reciben los avisos, pero no se les abre una reinducción.',
    refirmar: 'Volver a firmar los formatos',
    refirmarAyuda: 'Si lo apagas, valen los formatos que ya firmó. Aplica a las reinducciones que empiecen después del cambio.',
    textos: { activa: 'Sí', inactiva: 'No' },
  },
  campos: {
    diasSinAvance: { label: 'Primer recordatorio', ayuda: 'Días sin avanzar antes de avisar.', unidad: 'días' },
    repetirCadaDias: { label: 'Repetir cada', ayuda: 'Mientras la persona siga sin avanzar.', unidad: 'días' },
    vigenciaMeses: { label: 'Vigencia', ayuda: 'Contada desde la emisión.', unidad: 'meses' },
    avisoVencimientoDias: { label: 'Avisar antes de vencer', ayuda: 'A la persona y al responsable SST.', unidad: 'días' },
  },
  fueraDeRango: 'Escribe un número entre {min} y {max}.',
  avisoMayor: 'El aviso debe ser menor que la vigencia del certificado.',
  guardar: 'Guardar cambios',
  guardando: 'Guardando…',
  guardado: 'Cambios guardados.',
  actualizado: 'Último cambio: {fecha}',
} as const;
export type AdminPlazosTexts = typeof adminPlazosContent;
