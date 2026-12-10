/**
 * Logo, firmas y cargos que van en los certificados (y el logo, en los formatos), sin zod: los usan el navegador y
 * el servidor. Las claves son las mismas del snapshot del certificado (`certificados.datos.imagenes`).
 */

export const IMAGENES_EMPRESA = ['logo', 'firma_sst', 'firma_representante'] as const;
export type ImagenEmpresa = (typeof IMAGENES_EMPRESA)[number];

export const NOMBRE_IMAGEN_EMPRESA: Readonly<Record<ImagenEmpresa, string>> = {
  logo: 'logo',
  firma_sst: 'firma del responsable SST',
  firma_representante: 'firma del representante legal',
};

/**
 * `cargada`: lista para los certificados. `sin_cargar`: nunca se subió (o se quitó). `no_disponible`: está
 * registrada, pero el archivo no se pudo leer.
 */
export const ESTADOS_IMAGEN_EMPRESA = ['cargada', 'sin_cargar', 'no_disponible'] as const;
export type EstadoImagenEmpresa = (typeof ESTADOS_IMAGEN_EMPRESA)[number];

export const TIPOS_IMAGEN_EMPRESA = ['image/png', 'image/jpeg'] as const;
export type TipoImagenEmpresa = (typeof TIPOS_IMAGEN_EMPRESA)[number];

export const LIMITES_EMPRESA = {
  /** Por imagen (el mismo límite del bucket `empresa-marca`). Las tres juntas en base64 caben en el límite general de 2 MB. */
  imagenBytes: 500 * 1024,
  /** Lado mayor que acepta el servidor (un PNG se descomprime entero al armar el PDF). */
  ladoMaximo: 2000,
  /** Lado mayor al que la reduce el navegador: sobra para imprimir (el logo ocupa 180 pt). */
  ladoNavegador: 1200,
  cargo: 80,
} as const;

/** "logo, firma del responsable SST y firma del representante legal". */
export function listaImagenes(tipos: readonly ImagenEmpresa[]): string {
  const nombres = tipos.map((t) => NOMBRE_IMAGEN_EMPRESA[t]);
  return nombres.length < 2 ? (nombres[0] ?? '') : `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1] ?? ''}`;
}
