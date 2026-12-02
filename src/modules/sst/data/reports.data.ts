import type { UnsafeReportChannel } from '@modules/sst/domain/types';

/**
 * Canal de reportes de actos y condiciones inseguras (`/sst/reportes`).
 * Los componentes no contienen textos de negocio.
 *
 * QR: PNG oficial (`public/images/sst/qr-reportes.png`, 2600px), servido tal cual en "Descargar QR". La tarjeta
 * muestra una copia liviana de 800px (`qr-reportes-display.webp` + PNG de respaldo) generada con `npm run qr:display`.
 * IMPORTANTE: el QR apunta a `reportUrl` (verificado al decodificarlo). Si cambia el formulario, hay que reemplazar
 * el PNG oficial y volver a correr `npm run qr:display`.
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
  qrImageSrc: '/images/sst/qr-reportes.png',
  qrDisplaySrc: '/images/sst/qr-reportes-display.webp',
  qrDisplayFallbackSrc: '/images/sst/qr-reportes-display.png',
  qrDownloadFileName: 'qr-reportes-volador.png',
  qrAlt: 'Código QR para reportar actos y condiciones inseguras',
  qrHint: 'Escanea con la cámara de tu celular',
  qrSeparatorLabel: 'o',
  credentialTitle: 'Canal de reportes SST',
  reportUrl: 'https://docs.google.com/forms/d/e/1FAIpQLSebiJLmvo5GncZrBAr6--4aeitWwU6f8s-VSJljEBklSJC39A/viewform',
  reportUrlPending: false,
  ctaLabel: 'Reportar ahora',
  ctaPendingHint: 'Canal en configuración por el área de SG-SST',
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
  quickAccessLabel: 'Reportar riesgo',
} satisfies UnsafeReportChannel;
