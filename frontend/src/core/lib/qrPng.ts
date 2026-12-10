import { esTexto, pedir } from '@core/api/cliente';

/** Lado del PNG descargado (nítido al imprimirlo). */
const LADO_PNG = 1024;

/** Dibuja un SVG en un canvas cuadrado sobre fondo blanco y lo devuelve como PNG (`null` si el navegador no puede). */
async function svgAPng(svg: string): Promise<string | null> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = LADO_PNG;
    canvas.height = LADO_PNG;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, LADO_PNG, LADO_PNG);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, LADO_PNG, LADO_PNG);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Descarga como PNG un QR que el backend entrega en SVG, sin dependencias. `false` si no se pudo (sin red…). */
export async function descargarQrPng(svgUrl: string, nombre: string): Promise<boolean> {
  const respuesta = await pedir(svgUrl, { method: 'GET' }, esTexto, { leer: 'texto' });
  const png = respuesta.ok ? await svgAPng(respuesta.data) : null;
  if (!png) return false;
  const a = document.createElement('a');
  a.href = png;
  a.download = nombre;
  a.click();
  return true;
}
