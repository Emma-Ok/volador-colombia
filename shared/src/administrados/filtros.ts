/**
 * Filtros de la lista de administrados (trabajadores y contratistas del panel), sin zod: lo usan el navegador y el
 * servidor. El esquema que valida la query es el que ya usa el backend, `FiltrosTrabajadoresSchema`
 * (`shared/src/admin.ts`): no hay uno paralelo. El buscador (`buscar`) va en la barra, no cuenta como filtro.
 */
import type { FiltrosTrabajadores } from '../admin.ts';

/** Estado de la inducción de trabajadores y contratistas (filtro «Programa»; 0041). */
export const FILTROS_INDUCCION = ['asignada', 'sin_asignar', 'pendiente', 'completada'] as const;
export type FiltroInduccion = (typeof FILTROS_INDUCCION)[number];

/** Lo que se elige en el panel "Filtros" (todo menos el buscador y la página). */
export type FiltrosAdministrados = Pick<
  FiltrosTrabajadores,
  'estado' | 'tipo' | 'situacion' | 'formatosPendientes' | 'induccion' | 'incluirPrueba'
>;

/** Orden en que se muestran los filtros (panel y chips). */
export const CLAVES_FILTRO_ADMINISTRADOS = [
  'situacion',
  'estado',
  'tipo',
  'formatosPendientes',
  'induccion',
  'incluirPrueba',
] as const satisfies readonly (keyof FiltrosAdministrados)[];
export type ClaveFiltroAdministrados = (typeof CLAVES_FILTRO_ADMINISTRADOS)[number];

/** ¿Ese filtro está aplicado? (`formatosPendientes` solo si es `true`). */
export function filtroActivo(f: Readonly<Partial<FiltrosAdministrados>>, clave: ClaveFiltroAdministrados): boolean {
  const valor: unknown = f[clave];
  return clave === 'formatosPendientes' || clave === 'incluirPrueba' ? valor === true : typeof valor === 'string' && valor.length > 0;
}

/** Cuántos filtros hay aplicados: el número del botón "Filtros (n)". */
export function contarFiltrosActivos(f: Readonly<Partial<FiltrosAdministrados>>): number {
  return CLAVES_FILTRO_ADMINISTRADOS.filter((clave) => filtroActivo(f, clave)).length;
}

/** Los mismos filtros sin ninguno aplicado ("Limpiar"). */
export const SIN_FILTROS_ADMINISTRADOS: FiltrosAdministrados = {
  estado: undefined,
  tipo: undefined,
  situacion: undefined,
  formatosPendientes: false,
  induccion: undefined,
  incluirPrueba: false,
};
