import type { TipoReporte } from '@volador/shared/reportes-reglas';

/** Textos del formulario de reportes y "Mis reportes" (`/sst/reportes/nuevo`). */
export const reporteNuevoContent = {
  title: 'Reportar un riesgo',
  intro: 'Cuéntanos qué viste. Le llega de inmediato al responsable SST.',
  backLabel: 'Canal de reportes',
  form: {
    tipo: {
      legend: '¿Qué quieres reportar?',
      opciones: {
        acto: { titulo: 'Acto inseguro', ayuda: 'Algo que una persona hace: trabajar sin EPP, saltarse un procedimiento.' },
        condicion: { titulo: 'Condición insegura', ayuda: 'Algo del lugar o del equipo: cables expuestos, piso resbaloso.' },
      } satisfies Record<TipoReporte, { titulo: string; ayuda: string }>,
    },
    categoria: { label: 'Categoría', elegir: 'Elige una categoría' },
    lugar: { label: 'Lugar exacto', hint: 'Por ejemplo: torre 3, entrada al cuarto eléctrico.' },
    sede: { label: 'Sede o proyecto (opcional)', hint: 'Corrígela si estás en otra sede.' },
    descripcion: { label: 'Describe lo que viste', hint: 'No escribas datos médicos ni información privada de otras personas.' },
    contador: '{n} de {max}',
    foto: {
      titulo: 'Foto (opcional)',
      hint: 'Una foto ayuda a ubicar y corregir el riesgo. Tómala solo si es seguro.',
      tomar: 'Tomar foto',
      elegir: 'Elegir foto',
      cambiar: 'Cambiar foto',
      quitar: 'Quitar',
      alt: 'Foto que vas a enviar',
      preparando: 'Preparando la foto…',
      tipoInvalido: 'Usa una foto JPG, PNG o WebP.',
      demasiadoGrande: 'La foto pesa más de 5 MB. Toma otra o elige una más liviana.',
    },
    errores: {
      tipo: 'Elige si es un acto o una condición insegura.',
      categoriaId: 'Elige una categoría.',
      lugar: 'Escribe dónde está el riesgo.',
      sede: 'Revisa la sede.',
      descripcion: 'Describe lo que viste.',
    },
    revisa: 'Revisa los campos marcados.',
    restaurado: 'Recuperamos lo que habías escrito. Si tenías una foto, vuelve a elegirla.',
    enviar: 'Enviar reporte',
    reintentar: 'Reintentar',
    enviando: 'Enviando…',
    red: 'No hay conexión con el servidor. Lo que escribiste sigue aquí: intenta de nuevo cuando tengas señal.',
    sinCategorias: 'El responsable SST aún no ha configurado las categorías. Avísale directamente por ahora.',
  },
  subida: {
    titulo: 'Enviando la foto',
    detalle: 'Tu reporte {consecutivo} ya quedó registrado. No cierres esta página.',
    progreso: '{porcentaje} %',
    fallo: 'El reporte {consecutivo} quedó registrado, pero la foto no se envió.',
    red: 'Se perdió la señal. Intenta de nuevo.',
    reintentar: 'Reintentar foto',
    sinFoto: 'Terminar sin foto',
  },
  enviado: {
    titulo: 'Reporte {consecutivo} registrado',
    detalle: 'El responsable SST ya lo recibió. Guarda este número para hacerle seguimiento.',
    conFoto: 'La foto quedó adjunta.',
    otro: 'Hacer otro reporte',
  },
  mios: {
    titulo: 'Mis reportes',
    vacio: 'Aún no has hecho reportes.',
    error: 'No pudimos cargar tus reportes. Recarga la página para intentarlo de nuevo.',
    tipos: { acto: 'Acto inseguro', condicion: 'Condición insegura' } satisfies Record<TipoReporte, string>,
    accion: 'Qué se hizo',
  },
} as const;

export type ReporteNuevoTexts = typeof reporteNuevoContent;
