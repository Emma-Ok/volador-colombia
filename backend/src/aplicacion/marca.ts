/** Lectura del logo y las firmas para armar un PDF (certificados y su vista previa). */
import { IMAGENES_EMPRESA, type ImagenEmpresa } from '@volador/shared';
import type { MarcaRepository, RutasMarca } from '../puertos/marca.ts';
import type { ImagenesCertificado } from './certificadoPdf.ts';

export interface MarcaCargada {
  readonly imagenes: ImagenesCertificado;
  /** Están registradas, pero su archivo no se pudo leer. */
  readonly noDisponibles: readonly ImagenEmpresa[];
}

/** Imágenes que la empresa no tenía. Un certificado anterior a la 0030 no las registra: no hay nada que avisar. */
export function sinCargar(rutas: RutasMarca | undefined): ImagenEmpresa[] {
  return rutas ? IMAGENES_EMPRESA.filter((t) => rutas[t] === null) : [];
}

export async function cargarMarca(marca: Pick<MarcaRepository, 'descargarImagen'>, rutas: RutasMarca | undefined): Promise<MarcaCargada> {
  const leer = async (tipo: ImagenEmpresa) => {
    const ruta = rutas?.[tipo];
    return ruta ? marca.descargarImagen(ruta) : null;
  };
  const [logo, firmaSst, firmaRepresentante] = await Promise.all([leer('logo'), leer('firma_sst'), leer('firma_representante')]);
  const leidas = { logo, firma_sst: firmaSst, firma_representante: firmaRepresentante };
  return {
    imagenes: { logo, firmaSst, firmaRepresentante },
    noDisponibles: IMAGENES_EMPRESA.filter((t) => rutas?.[t] && !leidas[t]),
  };
}
