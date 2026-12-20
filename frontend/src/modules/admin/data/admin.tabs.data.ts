/** Pestañas del panel y de las fichas: ids de `?tab=` (sin guiones: son nombres de slot) y textos. */
export const adminTabsContent = {
  resumen: {
    etiqueta: 'Secciones del cumplimiento',
    tabs: [
      { id: 'personas', etiqueta: 'Personas' },
      { id: 'capacitacion', etiqueta: 'Capacitación' },
      { id: 'vencimientos', etiqueta: 'Vencimientos' },
      { id: 'descargas', etiqueta: 'Descargas' },
    ],
    descargasIntro: 'Los archivos salen con los datos de este momento.',
  },
  trabajador: {
    etiqueta: 'Secciones de la ficha',
    tabs: [
      { id: 'datos', etiqueta: 'Datos' },
      { id: 'capacitacion', etiqueta: 'Capacitación' },
      { id: 'evaluaciones', etiqueta: 'Evaluaciones' },
      { id: 'formatos', etiqueta: 'Formatos firmados' },
      { id: 'certificados', etiqueta: 'Certificados' },
      { id: 'historial', etiqueta: 'Historial' },
    ],
  },
  contratista: {
    etiqueta: 'Secciones de la ficha',
    tabs: [
      { id: 'datos', etiqueta: 'Datos' },
      { id: 'requisitos', etiqueta: 'Requisitos y certificado' },
      { id: 'evaluaciones', etiqueta: 'Capacitación y evaluación' },
      { id: 'formatos', etiqueta: 'Formatos firmados' },
    ],
  },
  ficha: {
    datosTitle: 'Datos de la persona',
    empresa: 'Empresa contratista',
    intentosTitle: 'Intentos de la evaluación',
    /** Con la evaluación de la versión fijada de la persona: {n} = sus intentos configurados. */
    intentosIntro:
      'Al reprobar el último intento, el video de ese módulo se reinicia solo y la persona recibe de nuevo sus {n} intentos. Los anteriores quedan aquí como archivados.',
    /** Sin una evaluación concreta (o sin intentos configurados). */
    intentosIntroGeneral:
      'Al reprobar el último intento, el video de ese módulo se reinicia solo y la persona recibe sus intentos de nuevo. Los anteriores quedan aquí como archivados.',
    sinFormatos: 'No tiene formatos digitales en su programa.',
    sinActividades: 'No tiene actividades de inducción para mostrar.',
    respuestasSoloSst: 'Las respuestas de las evaluaciones solo las abre el responsable SST.',
    certificadoTitle: 'Certificado',
    verPeligros: 'Ver peligros ({n})',
    verCertificado: 'Ver certificado',
  },
} as const;
