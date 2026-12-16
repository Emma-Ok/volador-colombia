import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ResumenAdmin } from '@volador/shared';
import { TabsDePagina } from '../src/core/ui/molecules/TabsDePagina';
import { adminTabsContent } from '../src/modules/admin/data/admin.tabs.data';
import { tabInicial, type VistaConTabs } from '../src/modules/admin/lib/tabs';
import { tarjetasClave, tarjetasVencimientos } from '../src/modules/admin/lib/tarjetasResumen';

const url = (query: string) => new URL(`https://portal.test/admin${query}`);
const VISTAS: readonly (readonly [VistaConTabs, string])[] = [
  ['resumen', 'resumen/ResumenPanel'],
  ['trabajador', 'ficha/FichaTrabajador'],
  ['contratista', 'ficha/FichaContratista'],
];

describe('tab que abre la página según ?tab=', () => {
  it('válido: ese; inválido, vacío o ausente: el primero', () => {
    expect(tabInicial('trabajador', url('?tab=certificados'))).toBe('certificados');
    expect(tabInicial('contratista', url('?tab=requisitos'))).toBe('requisitos');
    for (const query of ['?tab=otro', '?tab=', '']) {
      expect(tabInicial('trabajador', url(query))).toBe('datos');
      expect(tabInicial('contratista', url(query))).toBe('datos');
      expect(tabInicial('resumen', url(query))).toBe('personas');
    }
  });

  it('un tab de otra vista no existe aquí', () => {
    expect(tabInicial('contratista', url('?tab=historial'))).toBe('datos');
  });

  it('los enlaces viejos con filtros y los de las tarjetas abren la lista de personas', () => {
    expect(tabInicial('resumen', url('?estado=vencido&pagina=2'))).toBe('personas');
    const resumen = { personas: 3, porcentajeCumplimiento: 50, completados: 1, vencidos: 1, porVencer: 0 } as ResumenAdmin;
    const enlaces = [...tarjetasClave(resumen), ...tarjetasVencimientos(resumen, undefined)].flatMap((t) => (t.href ? [t.href] : []));
    expect(enlaces).toEqual(['/admin?estado=vencido#lista-titulo', '/admin?estado=por_vencer#lista-titulo']);
    for (const href of enlaces) expect(tabInicial('resumen', new URL(href, 'https://portal.test'))).toBe('personas');
  });
});

describe('paneles de las páginas', () => {
  it.each(VISTAS)('%s: cada tab tiene su panel (slot) y no sobra ninguno', (vista, archivo) => {
    const fuente = readFileSync(new URL(`../src/modules/admin/components/${archivo}.astro`, import.meta.url), 'utf8');
    const slots = [...fuente.matchAll(/<div slot="(\w+)"/g)].map((m) => m[1]);
    expect(slots).toEqual(adminTabsContent[vista].tabs.map((t) => t.id));
  });

  it('el servidor dibuja todos los paneles y solo deja a la vista el de la URL', () => {
    const html = renderToStaticMarkup(
      createElement(TabsDePagina, {
        tabs: [
          { id: 'uno', etiqueta: 'Uno' },
          { id: 'dos', etiqueta: 'Dos' },
        ],
        etiqueta: 'Secciones',
        inicial: 'dos',
        uno: 'Panel uno',
        dos: 'Panel dos',
      }),
    );
    expect(html).toMatch(/<div role="tabpanel"[^>]*hidden=""[^>]*>Panel uno</);
    expect(html).toMatch(/<div role="tabpanel"(?![^>]*hidden="")[^>]*>Panel dos</);
  });
});
