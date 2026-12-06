import qrcode from 'qrcode-generator';

/**
 * QR en SVG (vectorial: se imprime nítido a cualquier tamaño). Corrección de errores 'M' y un margen de 4 módulos
 * (zona de silencio del estándar). Cada fila se dibuja como tramos horizontales en un solo `<path>`.
 */
export function qrSvg(texto: string, titulo: string): string {
  const qr = qrcode(0, 'M');
  qr.addData(texto, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  const margen = 4;
  const lado = n + margen * 2;
  let d = '';
  for (let fila = 0; fila < n; fila++) {
    let col = 0;
    while (col < n) {
      if (!qr.isDark(fila, col)) {
        col++;
        continue;
      }
      const inicio = col;
      while (col < n && qr.isDark(fila, col)) col++;
      d += `M${inicio + margen} ${fila + margen}h${col - inicio}v1h-${col - inicio}z`;
    }
  }
  const tituloSeguro = titulo.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}" width="512" height="512" ` +
    `shape-rendering="crispEdges" role="img"><title>${tituloSeguro}</title>` +
    `<rect width="${lado}" height="${lado}" fill="#ffffff"/><path fill="#18181b" d="${d}"/></svg>`
  );
}
