import type { ImagenEmpresa, TipoImagenEmpresa } from '@volador/shared';

/** Ruta de cada imagen en el bucket privado `empresa-marca`; `null` = sin cargar. */
export type RutasMarca = Readonly<Record<ImagenEmpresa, string | null>>;

/** Lo que cambia (una clave ausente queda igual). */
export interface CambiosMarca {
  readonly imagenes: Partial<RutasMarca>;
  readonly responsableSstCargo?: string | null;
  readonly representanteLegalCargo?: string | null;
  readonly proyectoNombre?: string;
}

/** Logo y firmas (bucket `empresa-marca`) y cargos de los firmantes (`empresas`, 0030). */
export interface MarcaRepository {
  /** Nunca sobrescribe: los certificados emitidos siguen apuntando a su archivo. */
  subirImagen(path: string, contenido: Uint8Array, tipo: TipoImagenEmpresa): Promise<void>;
  /** `null` si no existe o no se pudo leer (queda en el log). */
  descargarImagen(path: string): Promise<Uint8Array | null>;
  guardar(empresaId: string, cambios: CambiosMarca): Promise<void>;
}
