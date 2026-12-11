import type { Plazos, PlazosEmpresa } from '@volador/shared';
import { LIMITES_PLAZOS } from '@volador/shared/reglas';
import type { AdminPlazosTexts } from '@modules/admin/data/admin.plazos.data';
import { formatTemplate } from '@modules/admin/lib/admin';

/** Plazos de la empresa en el formulario: los números se escriben como texto y se validan igual que en el servidor. */
export const CAMPOS_PLAZOS = ['diasSinAvance', 'repetirCadaDias', 'vigenciaMeses', 'avisoVencimientoDias'] as const;
export type CampoPlazo = (typeof CAMPOS_PLAZOS)[number];

export type BorradorPlazos = Readonly<Record<CampoPlazo, string>> & { readonly refirmarFormatos: boolean };
export type ErroresPlazos = Partial<Record<CampoPlazo, string>>;

export function esPlazosEmpresa(v: unknown): v is PlazosEmpresa {
  return (
    typeof v === 'object' && v !== null && CAMPOS_PLAZOS.every((c) => typeof Reflect.get(v, c) === 'number') && 'refirmarFormatos' in v
  );
}

export function borradorPlazos(p: Plazos): BorradorPlazos {
  return {
    diasSinAvance: String(p.diasSinAvance),
    repetirCadaDias: String(p.repetirCadaDias),
    vigenciaMeses: String(p.vigenciaMeses),
    avisoVencimientoDias: String(p.avisoVencimientoDias),
    refirmarFormatos: p.refirmarFormatos,
  };
}

const numero = (texto: string) => (/^\d{1,4}$/.test(texto.trim()) ? Number(texto) : Number.NaN);

export function plazosDe(b: BorradorPlazos): Plazos {
  return {
    diasSinAvance: numero(b.diasSinAvance),
    repetirCadaDias: numero(b.repetirCadaDias),
    vigenciaMeses: numero(b.vigenciaMeses),
    avisoVencimientoDias: numero(b.avisoVencimientoDias),
    refirmarFormatos: b.refirmarFormatos,
  };
}

/** Errores por campo; vacío si se puede guardar (mismas reglas que `PlazosPayloadSchema`). */
export function erroresPlazos(b: BorradorPlazos, texts: Pick<AdminPlazosTexts, 'fueraDeRango' | 'avisoMayor'>): ErroresPlazos {
  const plazos = plazosDe(b);
  const errores: ErroresPlazos = {};
  for (const campo of CAMPOS_PLAZOS) {
    const { min, max } = LIMITES_PLAZOS[campo];
    if (!(plazos[campo] >= min && plazos[campo] <= max)) errores[campo] = formatTemplate(texts.fueraDeRango, { min, max });
  }
  if (!errores.vigenciaMeses && !errores.avisoVencimientoDias && plazos.avisoVencimientoDias >= plazos.vigenciaMeses * 28) {
    errores.avisoVencimientoDias = texts.avisoMayor;
  }
  return errores;
}

export function hayCambiosPlazos(guardado: Plazos, b: BorradorPlazos): boolean {
  const antes = borradorPlazos(guardado);
  return b.refirmarFormatos !== antes.refirmarFormatos || CAMPOS_PLAZOS.some((c) => b[c].trim() !== antes[c]);
}
