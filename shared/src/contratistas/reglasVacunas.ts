/** Esquema de vacunación del contratista (0037). Constantes sin zod (navegador y servidor); el cálculo, en `vacunas.ts`. */

/** Estado de cada dosis: con archivo, su revisión; sin archivo, según la fecha estimada. */
export const ESTADOS_DOSIS = ['por_revisar', 'aprobada', 'rechazada', 'programada', 'atrasada'] as const;

/** Estado de la vacuna, calculado a partir de sus dosis. */
export const ESTADOS_VACUNA = ['completa', 'al_dia', 'por_revisar', 'atrasada', 'rechazada', 'pendiente'] as const;

/** Los mismos `check` de la base (`vacunas_esquema` y `empresa_ajustes`). */
export const LIMITES_VACUNAS = {
  dosis: { min: 1, max: 10 },
  diasDesdeAnterior: { min: 0, max: 3650 },
  margenDias: { min: 0, max: 365 },
} as const;

/** Días desde la dosis anterior (la primera, `null`). Lo usa la empresa que aún no tiene su esquema guardado. */
export const ESQUEMA_VACUNAS_POR_DEFECTO = {
  vacuna_tetano: [null, 28, 180],
  vacuna_fiebre_amarilla: [null],
} as const satisfies Readonly<Record<string, readonly (number | null)[]>>;

export const MARGEN_VACUNA_POR_DEFECTO = 30;
