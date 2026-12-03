/**
 * Genera la versión liviana del QR oficial para mostrar en /sst/reportes:
 *   public/images/sst/qr-reportes.png (oficial, 2600px)  →  qr-reportes-display.webp + qr-reportes-display.png (800px)
 * El PNG oficial no se toca: se sigue sirviendo en "Descargar QR".
 * Uso: `pnpm qr:display` (cada vez que se reemplace el PNG oficial). Usa `sharp` (devDependency, misma versión que trae Astro).
 */
import sharp from 'sharp';
import { statSync } from 'node:fs';

const dir = 'public/images/sst';
const source = `${dir}/qr-reportes.png`;
const size = 800;
const base = () => sharp(source).resize(size, size, { kernel: 'lanczos3' });

// Calidad 70: ~44 KB y se sigue decodificando con la URL exacta, incluso mostrado a 240px (verificado con zxing-cpp).
await base().webp({ quality: 70, effort: 6 }).toFile(`${dir}/qr-reportes-display.webp`);
await base().png({ palette: true, colours: 64, compressionLevel: 9, effort: 10 }).toFile(`${dir}/qr-reportes-display.png`);

for (const name of ['qr-reportes-display.webp', 'qr-reportes-display.png']) {
  console.log(`${name}: ${(statSync(`${dir}/${name}`).size / 1024).toFixed(1)} KB`);
}
