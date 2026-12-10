import { deflateSync } from 'node:zlib';
import type { EmpresaCertificado } from '../src/puertos/certificados.ts';
import type { MarcaRepository } from '../src/puertos/marca.ts';

/** Logo, firmas y cargos en memoria. Borrar una entrada de `archivos` simula un archivo que no se puede leer. */
export function crearMarcaEnMemoria(inicial: EmpresaCertificado) {
  const archivos = new Map<string, Uint8Array>();
  const marca = { empresa: inicial, archivos };
  const repo: MarcaRepository = {
    async subirImagen(path, contenido) {
      if (archivos.has(path)) throw new Error('el bucket no sobrescribe');
      archivos.set(path, contenido);
    },
    async descargarImagen(path) {
      return archivos.get(path) ?? null;
    },
    async guardar(empresaId, { imagenes, ...cargos }) {
      if (empresaId !== marca.empresa.id) return;
      marca.empresa = { ...marca.empresa, ...cargos, imagenes: { ...marca.empresa.imagenes, ...imagenes } };
    },
  };
  return Object.assign(marca, { repo });
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function bloque(tipo: string, datos: Uint8Array): Buffer {
  const cuerpo = Buffer.concat([Buffer.from(tipo, 'latin1'), datos]);
  const largo = Buffer.alloc(4);
  largo.writeUInt32BE(datos.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(cuerpo));
  return Buffer.concat([largo, cuerpo, crc]);
}

/** PNG RGBA real de un solo tono (distintos tonos → distintos bytes). */
export function pngReal(ancho: number, alto: number, tono = 0): Uint8Array {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(ancho, 0);
  ihdr.writeUInt32BE(alto, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const fila = Buffer.alloc(1 + ancho * 4, tono);
  fila[0] = 0;
  const pixeles = deflateSync(Buffer.concat(Array.from({ length: alto }, () => fila)));
  const firma = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return new Uint8Array(Buffer.concat([firma, bloque('IHDR', ihdr), bloque('IDAT', pixeles), bloque('IEND', new Uint8Array())]));
}
