import { describe, expect, it } from 'vitest';
import { FiltrosTrabajadoresSchema } from '@volador/shared';
import { contarFiltrosActivos, filtroActivo, SIN_FILTROS_ADMINISTRADOS } from '@volador/shared/administrados/filtros';

/** "Filtros (n)" del panel: cuenta lo elegido en el panel de filtros, nunca el buscador ni la página. */
describe('contarFiltrosActivos', () => {
  it('sin filtros: 0', () => {
    expect(contarFiltrosActivos(SIN_FILTROS_ADMINISTRADOS)).toBe(0);
    expect(contarFiltrosActivos({})).toBe(0);
  });

  it('cuenta cada filtro aplicado', () => {
    expect(contarFiltrosActivos({ estado: 'completado' })).toBe(1);
    expect(contarFiltrosActivos({ estado: 'en_progreso', tipo: 'Contratista', situacion: 'retirados', formatosPendientes: true })).toBe(4);
  });

  it('formatos pendientes solo cuenta si es true; textos vacíos no cuentan', () => {
    expect(contarFiltrosActivos({ formatosPendientes: false })).toBe(0);
    expect(filtroActivo({ estado: '' as never }, 'estado')).toBe(false);
  });

  it('con la query que valida el backend: el buscador y la página no cuentan; los valores inválidos tampoco', () => {
    const f = FiltrosTrabajadoresSchema.parse({
      buscar: 'ana',
      pagina: '3',
      estado: 'no-existe',
      tipo: 'Trabajador',
      formatosPendientes: '1',
    });
    expect(contarFiltrosActivos(f)).toBe(2);
  });
});
