# Imágenes

- `sst/qr-reportes.png` — QR oficial (2600px) del canal de reportes de actos y condiciones inseguras. Se sirve
  tal cual en "Descargar QR". Apunta a `reportUrl`: si cambia el formulario, reemplázalo.
- `sst/qr-reportes-display.webp` / `.png` — copia liviana (800px, < 60 KB) que muestra la tarjeta de reporte.
  Se generan desde el oficial con `npm run qr:display` (no se editan a mano).

Las rutas viven en `src/modules/sst/data/reports.data.ts` (`qrImageSrc`, `qrDisplaySrc`, `qrDisplayFallbackSrc`).
