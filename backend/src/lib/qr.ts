import qrcode from 'qrcode-generator';
import { RANA_REPORTES_JPEG_BASE64 } from '../assets/ranaReportes.ts';

/** Zona de silencio del estándar: 4 módulos por lado. */
const MARGEN = 4;

type EsOscuro = (fila: number, col: number) => boolean;

function crearQr(texto: string, correccion: 'M' | 'H') {
  const qr = qrcode(0, correccion);
  qr.addData(texto, 'Byte');
  qr.make();
  return qr;
}

/** Los módulos oscuros como tramos horizontales de un solo `<path>`. */
function trazo(n: number, esOscuro: EsOscuro): string {
  let d = '';
  for (let fila = 0; fila < n; fila++) {
    let col = 0;
    while (col < n) {
      if (!esOscuro(fila, col)) {
        col++;
        continue;
      }
      const inicio = col;
      while (col < n && esOscuro(fila, col)) col++;
      d += `M${inicio + MARGEN} ${fila + MARGEN}h${col - inicio}v1h-${col - inicio}z`;
    }
  }
  return d;
}

function documento(lado: number, titulo: string, contenido: string): string {
  const tituloSeguro = titulo.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}" width="512" height="512" ` +
    `shape-rendering="crispEdges" role="img"><title>${tituloSeguro}</title>` +
    `<rect width="${lado}" height="${lado}" fill="#ffffff"/>${contenido}</svg>`
  );
}

/** QR en SVG (vectorial: se imprime nítido a cualquier tamaño). Corrección de errores 'M'. */
export function qrSvg(texto: string, titulo: string): string {
  const qr = crearQr(texto, 'M');
  const n = qr.getModuleCount();
  const d = trazo(n, (fila, col) => qr.isDark(fila, col));
  return documento(n + MARGEN * 2, titulo, `<path fill="#18181b" d="${d}"/>`);
}

/** Lado del hueco central frente al del código: tapa cerca del 7 % del área; la corrección 'H' recupera hasta el 30 %. */
const PROPORCION_HUECO = 0.27;

/**
 * QR de reportes con el diseño de la marca: degradado de azul a turquesa y la rana con casco en el centro. El turquesa
 * es más oscuro que el del arte original para que las cámaras lo lean también impreso o con poca luz.
 */
export function qrReportesSvg(texto: string, titulo: string): string {
  const qr = crearQr(texto, 'H');
  const n = qr.getModuleCount();
  const lado = n + MARGEN * 2;
  // `n` es impar: con un hueco impar queda centrado sin cortar módulos.
  const hueco = Math.floor((n * PROPORCION_HUECO) / 2) * 2 + 1;
  const desde = (n - hueco) / 2;
  const enHueco = (i: number) => i >= desde && i < desde + hueco;
  const d = trazo(n, (fila, col) => qr.isDark(fila, col) && !(enHueco(fila) && enHueco(col)));
  const imagen = desde + MARGEN + 0.5;
  return documento(
    lado,
    titulo,
    `<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="${MARGEN}" x2="0" y2="${lado - MARGEN}">` +
      `<stop offset="0" stop-color="#195eb9"/><stop offset="1" stop-color="#0b8a94"/></linearGradient></defs>` +
      `<path fill="url(#g)" d="${d}"/>` +
      `<image x="${imagen}" y="${imagen}" width="${hueco - 1}" height="${hueco - 1}" ` +
      `href="data:image/jpeg;base64,${RANA_REPORTES_JPEG_BASE64}"/>`,
  );
}
