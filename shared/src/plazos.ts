/**
 * Plazos de los recordatorios y del vencimiento de los certificados (0032), que configura el rol `sst` en
 * `/admin/configuracion/plazos`. Límites sin zod: `LIMITES_PLAZOS` de `@volador/shared/reglas`.
 */
import { z } from 'zod';
import { LIMITES_PLAZOS } from './reglas.ts';

const entero = ({ min, max }: { readonly min: number; readonly max: number }) =>
  z.number('Escribe un número.').int('Escribe un número entero.').min(min, `Mínimo ${min}.`).max(max, `Máximo ${max}.`);

const PlazosSchema = z.strictObject({
  /** Días sin avance para el primer recordatorio (es el `dias` de la regla `inscripcion_estancada`). */
  diasSinAvance: entero(LIMITES_PLAZOS.diasSinAvance),
  /** Cada cuántos días se repite mientras la persona no avance. */
  repetirCadaDias: entero(LIMITES_PLAZOS.repetirCadaDias),
  /** Vigencia de los certificados que se emitan desde ahora (los ya emitidos no cambian). */
  vigenciaMeses: entero(LIMITES_PLAZOS.vigenciaMeses),
  /** Con cuántos días de anticipación se avisa el vencimiento. */
  avisoVencimientoDias: entero(LIMITES_PLAZOS.avisoVencimientoDias),
  /** En la reinducción se vuelven a firmar los formatos (los módulos se repiten siempre). */
  refirmarFormatos: z.boolean(),
});
export type Plazos = z.infer<typeof PlazosSchema>;

/** `PUT /api/admin/plazos`. El aviso debe caber en la vigencia (un mes = 28 días, el caso más corto). */
export const PlazosPayloadSchema = PlazosSchema.refine((p) => p.avisoVencimientoDias < p.vigenciaMeses * 28, {
  path: ['avisoVencimientoDias'],
  message: 'El aviso debe ser menor que la vigencia del certificado.',
});

/** `GET /api/admin/plazos`. */
export const PlazosEmpresaSchema = z.object({ ...PlazosSchema.shape, actualizadoEn: z.string().nullable() });
export type PlazosEmpresa = z.infer<typeof PlazosEmpresaSchema>;
