import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ListaNotificaciones, Notificacion } from '@volador/shared';
import { filtrosDeTab, noLeidasDeTab, tabDesdeUrl, trasLeer, trasLeerTodas } from '../src/modules/admin/lib/bandejaNotificaciones';
import { claseNotificacion } from '../src/modules/admin/lib/categoriasNotificacion';
import { NotificacionesBandeja } from '../src/modules/admin/components/notificaciones/NotificacionesBandeja';
import { adminNotificacionesContent } from '../src/modules/admin/data/admin.notificaciones.data';

const NOTI = (id: string, evento: Notificacion['evento'], leidaEn: string | null = null): Notificacion => ({
  id: `00000000-0000-4000-8000-00000000000${id}`,
  evento,
  prioridad: 'alta',
  titulo: `Título ${id}`,
  mensaje: 'Mensaje',
  enlace: null,
  entidadTipo: null,
  entidadId: null,
  leidaEn,
  creadaEn: '2026-12-10T15:00:00.000Z',
});

const LISTA: ListaNotificaciones = {
  items: [NOTI('1', 'reporte_riesgo_nuevo'), NOTI('2', 'certificado_emitido', '2026-12-11T00:00:00.000Z'), NOTI('3', 'formato_firmado')],
  total: 3,
  pagina: 1,
  porPagina: 20,
  noLeidas: 2,
  noLeidasPorCategoria: { reportes: 1, capacitacion: 1, certificados: 0, contratistas: 0, otras: 0 },
};

const url = (q: string) => new URL(`http://localhost/admin/notificaciones${q}`);
const { bandeja, prioridades, categorias } = adminNotificacionesContent;

describe('tabs de la bandeja de notificaciones', () => {
  it('tab de la URL: válido, inválido → todas, y el enlace viejo ?noLeidas=1 → sin leer', () => {
    expect(tabDesdeUrl(url('?tab=reportes'))).toBe('reportes');
    expect(tabDesdeUrl(url('?tab=sin-leer'))).toBe('sin-leer');
    expect(tabDesdeUrl(url('?tab=nada'))).toBe('todas');
    expect(tabDesdeUrl(url('?noLeidas=1'))).toBe('sin-leer');
  });

  it('cada tab pide su query a la API (categoría o no leídas) y conserva la prioridad', () => {
    expect(filtrosDeTab('todas', undefined)).toEqual({ prioridad: undefined, pagina: undefined });
    expect(filtrosDeTab('sin-leer', 'alta')).toMatchObject({ noLeidas: true, prioridad: 'alta' });
    expect(filtrosDeTab('certificados', undefined, 2)).toEqual({ prioridad: undefined, pagina: 2, categoria: 'certificados' });
  });

  it('contadores por tab; leer una baja el de su categoría y "leer todas" deja todo en cero', () => {
    expect(noLeidasDeTab(LISTA, 'todas')).toBe(2);
    expect(noLeidasDeTab(LISTA, 'reportes')).toBe(1);
    const primera = LISTA.items[0];
    if (!primera) throw new Error('sin datos');
    const leida = trasLeer(LISTA, primera, 1, '2026-12-12T00:00:00.000Z');
    expect(leida.noLeidasPorCategoria).toMatchObject({ reportes: 0, capacitacion: 1 });
    expect(leida.items[0]?.leidaEn).toBe('2026-12-12T00:00:00.000Z');
    expect(trasLeer(leida, { ...primera, leidaEn: 'x' }, 1, 'y')).toBe(leida);
    const todas = trasLeerTodas(LISTA, 'z');
    expect(todas.noLeidas).toBe(0);
    expect(todas.items.every((n) => n.leidaEn !== null)).toBe(true);
  });

  it('color por categoría: borde fuerte siempre; la no leída con el tinte más intenso', () => {
    expect(claseNotificacion('reporte_riesgo_nuevo', false)).toContain('bg-warning-tint');
    expect(claseNotificacion('reporte_riesgo_nuevo', true)).toContain('bg-warning-soft');
    expect(claseNotificacion('certificado_emitido', true)).toContain('border-l-success-graphic');
    expect(claseNotificacion('aptitud_medica_restriccion', false)).toContain('bg-contractor-tint');
    expect(claseNotificacion('evento_nuevo', false)).toContain('border-l-locked');
  });

  it('render: tabs con contador, categoría escrita en cada fila y no leída en negrita', () => {
    const html = renderToStaticMarkup(
      createElement(NotificacionesBandeja, {
        lista: LISTA,
        tabInicial: 'todas',
        prioridad: undefined,
        texts: { bandeja, prioridades, categorias },
      }),
    );
    expect(html).toContain('role="tablist"');
    for (const etiqueta of ['Todas', 'Sin leer', 'Reportes', 'Capacitación', 'Certificados', 'Contratistas'])
      expect(html).toContain(etiqueta);
    expect(html).not.toContain('>Otras<'); // sin ninguna de "otras", no hay tab
    expect(html).toContain('data-categoria="reportes"');
    expect(html).toContain('Categoría: </span>Reportes');
    expect(html).toMatch(/font-semibold[^"]*">Título 1/);
    expect(html).toMatch(/font-medium[^"]*">Título 2/);
  });

  it('render: vacío por categoría con su nombre', () => {
    const vacia = { ...LISTA, items: [], total: 0 };
    const html = renderToStaticMarkup(
      createElement(NotificacionesBandeja, {
        lista: vacia,
        tabInicial: 'reportes',
        prioridad: undefined,
        texts: { bandeja, prioridades, categorias },
      }),
    );
    expect(html).toContain('No tienes notificaciones de Reportes.');
  });
});
