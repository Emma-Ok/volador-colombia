import type { UnsafeReportChannel } from '@modules/sst/domain/types';

/**
 * Canal de reportes de actos y condiciones inseguras (`/sst/reportes`).
 * Los componentes no contienen textos de negocio.
 *
 * El destino de "Reportar ahora" (formulario del portal o dirección externa) y el QR salen de la API
 * (`useCanalReportes` y `API_REPORTES.qr`): se cambian desde el panel, sin tocar este archivo.
 */
export const unsafeReportChannel = {
  title: 'Reporte de actos y condiciones inseguras',
  description:
    'Si identificas una situación que pueda causar daño a personas, equipos o instalaciones, repórtala de inmediato. Tu reporte ayuda a prevenir accidentes.',
  examplesTitle: 'Ejemplos de lo que debes reportar',
  examples: [
    'Trabajos en alturas sin arnés o con línea de vida en mal estado',
    'No uso de elementos de protección personal (EPP)',
    'Cables eléctricos expuestos o conexiones improvisadas',
    'Herramientas o equipos defectuosos o sin guardas',
    'Derrames, pisos resbalosos o zonas sin señalizar',
    'Almacenamiento inadecuado de sustancias químicas',
  ],
  qrDownloadFileName: 'qr-reportes-volador.png',
  qrAlt: 'Código QR para reportar actos y condiciones inseguras',
  qrError: 'No pudimos cargar el código QR. Revisa tu señal e intenta de nuevo.',
  qrHint: 'Escanea con la cámara de tu celular',
  qrSeparatorLabel: 'o',
  credentialTitle: 'Canal de reportes SST',
  ctaLabel: 'Reportar ahora',
  howItWorksTitle: '¿Cómo funciona el reporte?',
  howItWorks: [
    { id: 'identificar-riesgo', title: 'Identifica el riesgo' },
    { id: 'abrir-canal', title: 'Escanea el QR o abre el enlace' },
    { id: 'adjuntar-evidencia', title: 'Adjunta foto y ubicación' },
  ],
  downloadQrLabel: 'Descargar QR',
  showQrLabel: 'Mostrar QR para que otro lo escanee',
  qrModalTitle: 'Escanea para reportar',
  qrBrightnessHint: 'Sube el brillo de tu pantalla para que se lea mejor',
  close: 'Cerrar',
  pageHref: '/sst/reportes',
  backHref: '/sst',
  backLabel: 'Volver a la inducción',
  backLabelContratista: 'Volver a tu ingreso',
  quickAccessLabel: 'Reportar riesgo',
} satisfies UnsafeReportChannel;
