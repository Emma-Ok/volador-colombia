import { z } from 'zod';

/** Rango de fechas (`aaaa-mm-dd`) de los filtros: el mismo día es válido; "Hasta" antes de "Desde", no. */
export const RangoFechas = z.object({ desde: z.iso.date(), hasta: z.iso.date() }).refine((r) => r.hasta >= r.desde, {
  message: 'Hasta no puede ser anterior a Desde',
  path: ['hasta'],
});
export type RangoFechas = z.infer<typeof RangoFechas>;

/** Mensaje si las dos fechas están y el rango no es válido; con una sola no hay nada que comparar. */
export function errorRangoFechas({ desde, hasta }: { readonly [K in keyof RangoFechas]?: string | undefined }): string | null {
  if (!desde || !hasta) return null;
  const r = RangoFechas.safeParse({ desde, hasta });
  return r.success ? null : (r.error.issues[0]?.message ?? null);
}
