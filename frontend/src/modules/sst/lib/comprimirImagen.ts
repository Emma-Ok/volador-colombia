/**
 * Reduce una foto del celular antes de subirla (poca señal): lado mayor ≤ 2000 px y JPEG de calidad 0,82, con el
 * canvas del navegador (sin dependencias). Un carné o una cédula siguen legibles y pasan de 3–12 MB a unos
 * cientos de KB. PDF, imágenes pequeñas o un resultado que no ahorre nada se devuelven tal cual; si el navegador
 * no puede decodificar la imagen, también (el servidor valida igual el tipo y el tamaño).
 */
export const REDUCCION_FOTO = {
  ladoMaximo: 2000,
  calidad: 0.82,
  /** Por debajo de este tamaño no vale la pena recomprimir. */
  minBytes: 800 * 1024,
} as const;

const TIPOS_IMAGEN = new Set(['image/jpeg', 'image/png']);

/** Medidas finales manteniendo la proporción (nunca agranda). */
export function medidasReducidas(ancho: number, alto: number, ladoMaximo: number = REDUCCION_FOTO.ladoMaximo) {
  const escala = Math.min(1, ladoMaximo / Math.max(ancho, alto, 1));
  return { ancho: Math.max(1, Math.round(ancho * escala)), alto: Math.max(1, Math.round(alto * escala)) };
}

/** `foto.png` → `foto.jpg` (el contenido pasa a JPEG). */
export function nombreJpeg(nombre: string): string {
  const base = nombre.replace(/\.[^./\\]+$/, '');
  return `${base || 'foto'}.jpg`;
}

async function decodificar(
  archivo: File,
): Promise<{ readonly fuente: CanvasImageSource; readonly ancho: number; readonly alto: number; readonly cerrar: () => void } | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      // `from-image`: respeta la orientación EXIF (fotos tomadas en vertical).
      const bitmap = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
      return { fuente: bitmap, ancho: bitmap.width, alto: bitmap.height, cerrar: () => bitmap.close() };
    } catch {
      // Navegadores sin las opciones de createImageBitmap: se intenta con <img>.
    }
  }
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return { fuente: img, ancho: img.naturalWidth, alto: img.naturalHeight, cerrar: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}

function aBlob(canvas: HTMLCanvasElement, calidad: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', calidad));
}

export async function reducirFoto(archivo: File): Promise<File> {
  if (!TIPOS_IMAGEN.has(archivo.type) || archivo.size < REDUCCION_FOTO.minBytes) return archivo;
  const imagen = await decodificar(archivo);
  if (!imagen) return archivo;
  try {
    const { ancho, alto } = medidasReducidas(imagen.ancho, imagen.alto);
    const canvas = document.createElement('canvas');
    canvas.width = ancho;
    canvas.height = alto;
    const ctx = canvas.getContext('2d');
    if (!ctx) return archivo;
    // Un PNG con transparencia queda sobre blanco (JPEG no tiene canal alfa).
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, ancho, alto);
    ctx.drawImage(imagen.fuente, 0, 0, ancho, alto);
    const blob = await aBlob(canvas, REDUCCION_FOTO.calidad);
    canvas.width = 0;
    canvas.height = 0;
    if (!blob || blob.size >= archivo.size) return archivo;
    return new File([blob], nombreJpeg(archivo.name), { type: 'image/jpeg', lastModified: archivo.lastModified });
  } catch {
    return archivo;
  } finally {
    imagen.cerrar();
  }
}
