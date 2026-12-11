// Íconos de la PWA desde el monograma de `public/favicon.svg` (mismos colores y trazo). Se corre a mano si cambia
// la marca: `node scripts/iconos-pwa.mjs` (desde frontend/). Los PNG quedan en `public/icons/` y se versionan.
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';

const FONDO = '#234a3a';
const TRAZO =
  '<g fill="none" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" transform="skewX(-12) translate(3 0)"><path d="M6 10.5 10 21.5 14 10.5"/><path d="M26 12.2a5.6 5.6 0 1 0 0 7.6"/></g>';

/** `redondeado`: esquinas como el favicon. `escala` < 1 deja margen (zona segura de los íconos maskable, 80 %). */
function svg({ redondeado, escala }) {
  const desplazamiento = (32 - 32 * escala) / 2;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" ${redondeado ? 'rx="7"' : ''} fill="${FONDO}"/>` +
      `<g transform="translate(${desplazamiento} ${desplazamiento}) scale(${escala})">${TRAZO}</g></svg>`,
  );
}

const salida = new URL('../public/icons/', import.meta.url);
await mkdir(salida, { recursive: true });
const iconos = [
  ['icon-192.png', 192, { redondeado: true, escala: 1 }],
  ['icon-512.png', 512, { redondeado: true, escala: 1 }],
  ['icon-maskable-512.png', 512, { redondeado: false, escala: 0.7 }],
  ['apple-touch-icon.png', 180, { redondeado: false, escala: 0.8 }],
];
await Promise.all(
  iconos.map(([nombre, lado, forma]) =>
    sharp(svg(forma), { density: 72 * (lado / 32) })
      .resize(lado, lado)
      .png()
      .toFile(new URL(nombre, salida).pathname),
  ),
);
console.log(`Íconos en ${salida.pathname}`);
