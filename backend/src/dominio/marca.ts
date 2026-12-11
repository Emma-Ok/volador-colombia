import { LIMITES_EMPRESA, NOMBRE_IMAGEN_EMPRESA, type ImagenEmpresa, type TipoImagenEmpresa } from '@volador/shared';
import { ErrorNoEncontrado, ErrorSinPermiso, ErrorValidacion } from './errores.ts';

export const erroresMarca = {
  soloResponsableSst: () =>
    new ErrorSinPermiso('solo_responsable_sst', 'Solo el responsable SST puede ver y cambiar el logo y las firmas de los certificados.'),
  imagenNoEncontrada: () => new ErrorNoEncontrado('imagen_no_encontrada', 'Esta imagen no está cargada.'),
  sinCambios: () => new ErrorValidacion('sin_cambios', 'No hay cambios para guardar.'),
  imagenInvalida: (tipo: ImagenEmpresa, motivo: string) =>
    new ErrorValidacion('imagen_invalida', `No se puede usar la imagen (${NOMBRE_IMAGEN_EMPRESA[tipo]}): ${motivo}`),
} as const;

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const JPEG = [0xff, 0xd8, 0xff] as const;

/** Tipo real por los primeros bytes. */
export function tipoImagen(bytes: Uint8Array): TipoImagenEmpresa | null {
  if (PNG.every((b, i) => bytes[i] === b)) return 'image/png';
  return JPEG.every((b, i) => bytes[i] === b) ? 'image/jpeg' : null;
}

/** CRC-32 de un bloque PNG. */
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Medidas de un PNG íntegro; `null` si está cortado o alterado. Recorre los bloques hasta IEND y comprueba el CRC de
 * cada uno, sin descomprimir: pdf-lib entra en un bucle sin fin con un PNG que no llega a IEND.
 */
export function medidasPng(bytes: Uint8Array): { readonly ancho: number; readonly alto: number } | null {
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tipoEn = (i: number) => String.fromCodePoint(...bytes.subarray(i + 4, i + 8));
  let i: number = PNG.length;
  if (bytes.byteLength < i + 25 || tipoEn(i) !== 'IHDR') return null;
  // Cada bloque: largo (4), tipo (4), datos y CRC (4) del tipo y los datos.
  while (i + 12 <= bytes.byteLength) {
    const fin = i + 8 + vista.getUint32(i);
    if (fin + 4 > bytes.byteLength || crc32(bytes.subarray(i + 4, fin)) !== vista.getUint32(fin)) return null;
    if (tipoEn(i) === 'IEND') return { ancho: vista.getUint32(16), alto: vista.getUint32(20) };
    i = fin + 4;
  }
  return null;
}

/** Problema de la imagen antes de abrirla, listo para mostrar; `null` si se puede intentar. */
export function problemaImagen(bytes: Uint8Array): string | null {
  const tipo = tipoImagen(bytes);
  if (!tipo) return 'debe ser PNG o JPG.';
  if (bytes.byteLength > LIMITES_EMPRESA.imagenBytes) return 'pesa más de 500 KB.';
  if (tipo === 'image/jpeg') return null;
  const medidas = medidasPng(bytes);
  if (!medidas || medidas.ancho === 0 || medidas.alto === 0) return 'el archivo está dañado.';
  const maximo = LIMITES_EMPRESA.ladoMaximo;
  return Math.max(medidas.ancho, medidas.alto) > maximo ? `mide más de ${maximo} píxeles de lado.` : null;
}

export const EXTENSION_IMAGEN: Readonly<Record<TipoImagenEmpresa, string>> = { 'image/png': 'png', 'image/jpeg': 'jpg' };
