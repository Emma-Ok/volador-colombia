import type {
  DestinatariosNotificacion,
  EventoNotificacion,
  PrioridadNotificacion,
  VariablePlantilla,
} from '@volador/shared/notificaciones-reglas';

/** Textos de las notificaciones del panel: campana, bandeja (`/admin/notificaciones`) y reglas (solo rol sst). */
export const adminNotificacionesContent = {
  eventos: {
    reporte_riesgo_nuevo: {
      titulo: 'Reporte de peligros nuevo',
      descripcion: 'Cuando un trabajador registra su identificación de peligros.',
    },
    evaluacion_reprobada_max_intentos: {
      titulo: 'Evaluación reprobada sin intentos',
      descripcion: 'Cuando alguien reprueba el último intento de una evaluación y debe volver a ver el video.',
    },
    certificado_emitido: {
      titulo: 'Certificado emitido',
      descripcion: 'Cuando alguien completa su programa y recibe el certificado.',
    },
    formato_firmado: {
      titulo: 'Formato firmado',
      descripcion: 'Cuando alguien firma un formato digital (solo el nombre del formato: nunca sus respuestas).',
    },
    inscripcion_estancada: {
      titulo: 'Inscripción sin avance',
      descripcion: 'Cuando alguien lleva varios días sin avanzar en su programa. Cada cuánto se repite se define en Plazos.',
    },
    reporte_condicion_nuevo: {
      titulo: 'Reporte de acto o condición insegura',
      descripcion: 'Cuando alguien reporta un acto o una condición insegura (nunca incluye la descripción ni la foto).',
    },
    certificado_por_vencer: {
      titulo: 'Certificado por vencer',
      descripcion: 'Con la anticipación definida en Plazos, una vez por certificado.',
    },
    certificado_vencido: {
      titulo: 'Certificado vencido',
      descripcion: 'Cuando un certificado vence. A los trabajadores se les abre la reinducción; a los contratistas, no.',
    },
  } satisfies Record<EventoNotificacion, { titulo: string; descripcion: string }>,
  prioridades: { alta: 'Alta', media: 'Media', baja: 'Baja' } satisfies Record<PrioridadNotificacion, string>,
  destinatarios: {
    todos_sst: 'Todos los responsables SST',
    especificos: 'Administradores específicos',
  } satisfies Record<DestinatariosNotificacion, string>,
  variables: {
    nombre: 'Nombre',
    sede: 'Sede',
    curso: 'Curso',
    programa: 'Programa',
    formato: 'Formato',
    dias: 'Días',
    consecutivo: 'Consecutivo',
    tipo: 'Tipo',
    categoria: 'Categoría',
    lugar: 'Lugar',
    vence: 'Vence',
  } satisfies Record<VariablePlantilla, string>,
  campana: {
    abrir: 'Notificaciones',
    sinLeer: '{n} sin leer',
    titulo: 'Notificaciones',
    vacio: 'No tienes notificaciones.',
    cargando: 'Cargando…',
    error: 'No pudimos cargar las notificaciones.',
    leerTodas: 'Marcar todas como leídas',
    verTodas: 'Ver todas',
  },
  bandeja: {
    title: 'Notificaciones',
    intro: 'Avisos de lo que pasa en el recorrido de tu empresa. Al abrir una notificación queda marcada como leída.',
    configurar: 'Configurar notificaciones',
    filtros: { label: 'Filtrar notificaciones', todas: 'Todas', noLeidas: 'No leídas', prioridad: 'Prioridad', todasPrioridades: 'Todas' },
    vacio: 'No hay notificaciones con estos filtros.',
    nueva: 'Nueva',
    leida: 'Leída',
    marcarLeida: 'Marcar como leída',
    leerTodas: 'Marcar todas como leídas',
    abrir: 'Abrir',
    anterior: 'Anterior',
    siguiente: 'Siguiente',
    pagina: 'Página {pagina} de {paginas}',
    error: 'No pudimos actualizar la notificación. Intenta de nuevo.',
  },
  reglas: {
    title: 'Configuración de notificaciones',
    intro:
      'Decide qué eventos te avisan, con qué prioridad, a quién y con qué texto. Las variables entre llaves se reemplazan por los datos de la persona: nunca se incluyen respuestas ni datos de salud.',
    volver: 'Volver a las notificaciones',
    soloSst: 'Solo el responsable SST puede configurar las notificaciones.',
    activa: 'Activa',
    inactiva: 'Inactiva',
    prioridad: 'Prioridad',
    titulo: 'Título',
    mensaje: 'Mensaje',
    variables: 'Variables disponibles (toca para insertar):',
    vistaPrevia: 'Vista previa con datos de ejemplo',
    destinatarios: 'Destinatarios',
    sinAdmins: 'No hay otros administradores activos en tu empresa.',
    rolConsulta: 'consulta',
    dias: 'Días sin avance',
    diasAyuda: 'Avisa cuando alguien lleve este número de días o más sin avanzar.',
    guardar: 'Guardar cambios',
    descartar: 'Descartar',
    sinCambios: 'Sin cambios',
    guardado: 'Cambios guardados.',
    confirmarTitulo: '¿Guardar la regla «{evento}»?',
    confirmarTexto: 'Los cambios aplican a las próximas notificaciones; las que ya se enviaron no cambian.',
    confirmar: 'Guardar',
    cancelar: 'Cancelar',
    caracteres: '{n} de {max}',
    error: 'No pudimos guardar. Revisa los campos e intenta de nuevo.',
  },
} as const;

export type NotificacionesTexts = typeof adminNotificacionesContent;
