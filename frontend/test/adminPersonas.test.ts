import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ListaTrabajadores } from '@volador/shared';
import { PersonasLista } from '../src/modules/admin/components/PersonasLista';
import { ListaAcciones } from '../src/modules/admin/components/ListaAcciones';
import { adminContent } from '../src/modules/admin/data/admin.data';
import { filtrosDesdeUrl, hayFiltros, isListaTrabajadores, listaHref, type FiltrosLista } from '../src/modules/admin/lib/admin';
import { reducirPersonas, SIN_FILTROS, type EstadoPersonas } from '../src/modules/admin/services/usePersonasLista';

const lista = (total: number): ListaTrabajadores => ({ filas: [], total, pagina: 1, porPagina: 20 });
const pintar = (total: number, filtros: FiltrosLista = SIN_FILTROS) =>
  renderToStaticMarkup(createElement(PersonasLista, { inicial: lista(total), filtrosIniciales: filtros }));

describe('filtros de personas en la URL', () => {
  it('van y vuelven iguales', () => {
    const filtros: FiltrosLista = {
      buscar: 'Peña',
      estado: 'en_progreso',
      tipo: 'Contratista',
      formatosPendientes: true,
      situacion: 'retirados',
      pagina: 2,
    };
    expect(filtrosDesdeUrl(new URL(listaHref(filtros, 2), 'https://portal.test'))).toEqual(filtros);
    expect(listaHref(SIN_FILTROS, 1)).toBe('/admin');
  });

  it('la página no cuenta como filtro', () => {
    expect(hayFiltros({ ...SIN_FILTROS, pagina: 3 })).toBe(false);
    expect(hayFiltros({ ...SIN_FILTROS, formatosPendientes: true })).toBe(true);
  });
});

describe('estado de la lista', () => {
  const inicial: EstadoPersonas = { texto: '', filtros: SIN_FILTROS, lista: lista(23), cargando: false, error: null, aviso: null };

  it('aviso tras crear a alguien: se ve hasta el siguiente filtro', () => {
    const avisado = reducirPersonas(inicial, { tipo: 'avisar', aviso: 'Ana quedó registrado.' });
    expect(avisado.aviso).toBe('Ana quedó registrado.');
    expect(reducirPersonas(avisado, { tipo: 'filtrar', filtros: SIN_FILTROS }).aviso).toBeNull();
  });

  it('filtrar conserva la lista anterior hasta que llega la nueva', () => {
    const pidiendo = reducirPersonas({ ...inicial, error: 'x' }, { tipo: 'filtrar', filtros: { ...SIN_FILTROS, estado: 'completado' } });
    expect(pidiendo).toMatchObject({ cargando: true, error: null, lista: { total: 23 } });
    expect(reducirPersonas(pidiendo, { tipo: 'cargada', lista: lista(4) })).toMatchObject({ cargando: false, lista: { total: 4 } });
  });

  it('un fallo avisa y deja los filtros para reintentar', () => {
    const filtros = { ...SIN_FILTROS, buscar: 'ana' };
    const fallida = reducirPersonas({ ...inicial, filtros, cargando: true }, { tipo: 'fallida', error: 'Sin conexión' });
    expect(fallida).toMatchObject({ cargando: false, error: 'Sin conexión', filtros });
  });
});

describe('barra de filtros', () => {
  it('cuenta las personas y solo ofrece limpiar con algún filtro', () => {
    expect(pintar(23)).toContain('23 personas');
    expect(pintar(1)).toContain('1 persona<');
    expect(pintar(23)).not.toContain('Limpiar filtros');
    expect(pintar(4, { ...SIN_FILTROS, tipo: 'Contratista' })).toContain('Limpiar filtros');
  });

  it('buscador con nombre accesible, el botón "Filtros" abre el panel y no hay botón Filtrar', () => {
    const html = pintar(23);
    expect(html).toContain('aria-label="Buscar por nombre o cédula"');
    expect(html).toMatch(/aria-haspopup="dialog"[^>]*data-filtros-boton/);
    expect(html).not.toContain('type="submit"');
  });
});

describe('respuesta de la API', () => {
  it('valida la forma mínima', () => {
    expect(isListaTrabajadores({ ...lista(1), filas: [{ id: 'a', nombre: 'Ana' }] })).toBe(true);
    expect(isListaTrabajadores({ filas: [], total: 1 })).toBe(false);
    expect(isListaTrabajadores({ ...lista(1), filas: [{ id: 1 }] })).toBe(false);
  });
});

describe('Nuevo trabajador', () => {
  it('abre un modal en el panel: es un botón, ya no un enlace a /admin/trabajadores/nuevo', () => {
    const { lista: textos, importar, form, tipos, routes } = adminContent;
    const html = renderToStaticMarkup(createElement(ListaAcciones, { texts: { lista: textos, importar, form, tipos }, networkError: '' }));
    expect(html).toMatch(/<button[^>]*aria-haspopup="dialog"[^>]*>.*Nuevo trabajador/);
    expect(html).not.toContain(`href="${routes.nuevo}"`);
  });
});
