/** Imagen de marca declarada en datos (archivo en `public/`). Dimensiones explícitas: cero CLS. */
export interface BrandImage {
  /** Ruta pública, p. ej. `/images/brand/logo.svg`. */
  readonly src: string;
  readonly alt: string;
  readonly width: number;
  readonly height: number;
}

export interface BrandIdentity {
  /** Monograma del logotipo (se dibuja en lima itálica). */
  readonly monogram: string;
  /** Logotipos oficiales en orden de preferencia; si ninguno existe se recrea tipográficamente. */
  readonly logoCandidates: readonly BrandImage[];
}
