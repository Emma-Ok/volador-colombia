import type { Plazos } from '@volador/shared';

/** Plazos guardados en `empresa_ajustes` (los días sin avance viven en la regla `inscripcion_estancada`). */
export type AjustesPlazos = Omit<Plazos, 'diasSinAvance'>;

export interface PlazosRepository {
  /** `null` si la empresa aún no tiene ajustes (aplican `PLAZOS_POR_DEFECTO`). */
  find(empresaId: string): Promise<(AjustesPlazos & { readonly actualizadoEn: string }) | null>;
  guardar(empresaId: string, ajustes: AjustesPlazos, adminId: string, updatedAt: string): Promise<void>;
}
