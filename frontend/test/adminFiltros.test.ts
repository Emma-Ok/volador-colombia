import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PersonasFiltros, textoChip } from '@modules/admin/components/PersonasFiltros';
import { adminContent } from '@modules/admin/data/admin.data';
import { SIN_FILTROS } from '@modules/admin/services/usePersonasLista';
import { volverDesde } from '@modules/admin/lib/admin';

const { lista } = adminContent;
const barra = (filtros = SIN_FILTROS) =>
  renderToStaticMarkup(createElement(PersonasFiltros, { texto: '', filtros, onEscribir: () => undefined, onFiltrar: () => undefined }));

describe('barra de filtros de personas', () => {
  it('sin filtros: "Filtros" y ningún chip', () => {
    const h = barra();
    expect(h).toContain(`>${lista.filtros}</span>`);
    expect(h).not.toContain('data-filtros-chips');
  });

  it('con filtros: "Filtros (n)" y un chip con X por cada uno', () => {
    const h = barra({ ...SIN_FILTROS, estado: 'completado', formatosPendientes: true });
    expect(h).toContain('Filtros (2)');
    expect(h.match(/aria-label="Quitar filtro: /g)).toHaveLength(2);
    expect(h).toContain(`${lista.estadoLabel}: ${adminContent.estados.completado}`);
  });

  it('nada se desliza de lado: los chips hacen salto de línea', () => {
    expect(barra({ ...SIN_FILTROS, tipo: 'Contratista' })).toMatch(/<ul aria-label="Filtros aplicados" class="flex flex-wrap/);
    expect(barra()).not.toContain('overflow-x-auto');
  });

  it('texto del chip', () => {
    expect(textoChip({ ...SIN_FILTROS, tipo: 'Contratista' }, 'tipo')).toBe(`${lista.tipoLabel}: Contratista`);
  });
});

describe('Volver desde la ficha', () => {
  const origen = 'https://portal.test';
  const listas = ['/admin', '/admin/contratistas'];
  it('vuelve a la lista con sus filtros', () => {
    expect(volverDesde(`${origen}/admin?estado=completado&pagina=2`, origen, listas, '/admin')).toBe('/admin?estado=completado&pagina=2');
  });
  it('otro origen, otra ruta o sin referer: la lista por defecto', () => {
    expect(volverDesde('https://otro.test/admin?estado=x', origen, listas, '/admin')).toBe('/admin');
    expect(volverDesde(`${origen}/admin/notificaciones`, origen, listas, '/admin')).toBe('/admin');
    expect(volverDesde(null, origen, listas, '/admin')).toBe('/admin');
    expect(volverDesde('no es url', origen, listas, '/admin')).toBe('/admin');
  });
});
