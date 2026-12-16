import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BotonConCarga } from '@core/ui/atoms/BotonConCarga';
import { Button } from '@core/ui/atoms/Button';
import { Cargando } from '@core/ui/atoms/Cargando';
import { Skeleton } from '@core/ui/atoms/Skeleton';
import { estadoCargaDe } from '@core/ui/estadoCarga';
import { EstadoCarga, TEXTOS_ESTADO_CARGA } from '@core/ui/molecules/EstadoCarga';
import { puedeCerrar } from '@core/ui/molecules/Modal';
import { Tabs } from '@core/ui/molecules/Tabs';
import { indiceTrasTecla, tabDeUrl, urlConTab } from '@core/ui/tabs';
import { ReintentarCarga } from '@modules/admin/components/ReintentarCarga';

/**
 * Componentes de carga, Modal y Tabs. El frontend prueba sin DOM (vitest en `node` + `renderToStaticMarkup`): lo
 * interactivo (Esc, foco que vuelve, flechas) se cubre con su lógica pura; el comportamiento del Dialog lo da Radix.
 */

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

describe('Cargando', () => {
  it('es un status anunciado con texto oculto por defecto', () => {
    const h = html(createElement(Cargando));
    expect(h).toContain('role="status"');
    expect(h).toContain('aria-live="polite"');
    expect(h).toContain('<span class="sr-only">Cargando…</span>');
  });

  it('el giro respeta reducir movimiento (solo motion-safe)', () => {
    const h = html(createElement(Cargando, { tamano: 'lg' }));
    expect(h).toContain('motion-safe:animate-spin');
    expect(h).not.toMatch(/(?<!:)animate-spin/);
    expect(h).toContain('size-8');
  });
});

describe('Skeleton', () => {
  it.each(['lista', 'tarjeta', 'tabla'] as const)('%s es decorativo', (variante) => {
    const h = html(createElement(Skeleton, { variante }));
    expect(h).toContain('aria-hidden="true"');
    expect(h).toContain(`data-skeleton="${variante}"`);
    expect(h).toContain('motion-safe:animate-pulse');
  });
});

describe('EstadoCarga', () => {
  it('estadoCargaDe: cargando manda; luego error, vacío y listo', () => {
    expect(estadoCargaDe({ cargando: true, error: 'x' })).toBe('cargando');
    expect(estadoCargaDe({ cargando: false, error: 'x' })).toBe('error');
    expect(estadoCargaDe({ cargando: false, error: null, vacio: true })).toBe('vacio');
    expect(estadoCargaDe({ cargando: false })).toBe('listo');
  });

  it('cargando: esqueleto con un status para lectores de pantalla (nunca en blanco)', () => {
    const h = html(createElement(EstadoCarga, { estado: 'cargando', carga: 'tabla' }, 'contenido'));
    expect(h).toContain('role="status"');
    expect(h).toContain('data-skeleton="tabla"');
    expect(h).not.toContain('contenido');
  });

  it('error: mensaje y "Reintentar" solo si hay cómo reintentar', () => {
    const con = html(createElement(EstadoCarga, { estado: 'error', mensajeError: 'Sin red', onReintentar: () => undefined }));
    expect(con).toContain('role="alert"');
    expect(con).toContain('Sin red');
    expect(con).toContain(TEXTOS_ESTADO_CARGA.reintentar);
    expect(html(createElement(EstadoCarga, { estado: 'error' }))).not.toContain(TEXTOS_ESTADO_CARGA.reintentar);
  });

  it('vacío y listo', () => {
    expect(html(createElement(EstadoCarga, { estado: 'vacio', mensajeVacio: 'Nadie todavía' }))).toContain('Nadie todavía');
    expect(html(createElement(EstadoCarga, { estado: 'listo' }, 'contenido'))).toBe('contenido');
  });
});

describe('botón con carga', () => {
  it('cargando: deshabilitado, aria-busy y spinner en lugar del icono', () => {
    const h = html(createElement(Button, { cargando: true, icon: 'check', children: 'Guardar' }));
    expect(h).toContain('disabled=""');
    expect(h).toContain('aria-busy="true"');
    expect(h).toContain('motion-safe:animate-spin');
  });

  it('sin carga: normal', () => {
    const h = html(createElement(BotonConCarga, { onClick: () => Promise.resolve(), children: 'Enviar' }));
    expect(h).not.toContain('disabled=""');
    expect(h).not.toContain('aria-busy');
  });
});

describe('Modal: cuándo puede cerrarse', () => {
  it('Esc, fondo y X cierran por defecto', () => {
    for (const motivo of ['esc', 'fondo', 'boton'] as const) expect(puedeCerrar(motivo, {})).toBe(true);
  });

  it('sin cerrar con el fondo, Esc y la X siguen cerrando', () => {
    expect(puedeCerrar('fondo', { cerrarConFondo: false })).toBe(false);
    expect(puedeCerrar('esc', { cerrarConFondo: false })).toBe(true);
    expect(puedeCerrar('boton', { cerrarConFondo: false })).toBe(true);
  });

  it('ocupado: nada lo cierra', () => {
    for (const motivo of ['esc', 'fondo', 'boton'] as const) expect(puedeCerrar(motivo, { ocupado: true })).toBe(false);
  });
});

describe('Tabs', () => {
  it('flechas con vuelta al extremo, Inicio y Fin', () => {
    expect(indiceTrasTecla(0, 'ArrowRight', 3)).toBe(1);
    expect(indiceTrasTecla(2, 'ArrowRight', 3)).toBe(0);
    expect(indiceTrasTecla(0, 'ArrowLeft', 3)).toBe(2);
    expect(indiceTrasTecla(1, 'Home', 3)).toBe(0);
    expect(indiceTrasTecla(1, 'End', 3)).toBe(2);
    expect(indiceTrasTecla(1, 'Enter', 3)).toBeNull();
    expect(indiceTrasTecla(0, 'ArrowRight', 0)).toBeNull();
  });

  it('?tab= de la URL: solo ids conocidos', () => {
    const ids = ['datos', 'formatos', 'certificado'];
    expect(tabDeUrl('?tab=formatos', 'tab', ids, 'datos')).toBe('formatos');
    expect(tabDeUrl('?tab=otro', 'tab', ids, 'datos')).toBe('datos');
    expect(tabDeUrl('', 'tab', ids, 'datos')).toBe('datos');
  });

  it('la URL conserva lo demás y omite el primer tab', () => {
    expect(urlConTab('https://x.test/admin/p?buscar=ana', 'tab', 'formatos', 'datos')).toBe('/admin/p?buscar=ana&tab=formatos');
    expect(urlConTab('https://x.test/admin/p?tab=formatos', 'tab', 'datos', 'datos')).toBe('/admin/p');
  });

  it('roles ARIA, foco itinerante y contador', () => {
    const h = html(
      createElement(Tabs, {
        etiqueta: 'Ficha',
        inicial: 'b',
        tabs: [
          { id: 'a', etiqueta: 'Datos', contenido: 'A' },
          { id: 'b', etiqueta: 'Formatos', contador: 3, contenido: 'B' },
        ],
      }),
    );
    expect(h).toContain('role="tablist"');
    expect(h.match(/role="tab"/g)).toHaveLength(2);
    expect(h.match(/role="tabpanel"/g)).toHaveLength(2);
    expect(h).toMatch(/aria-selected="true" [^>]*tabindex="0"[^>]*>Formatos<span[^>]*>3<\/span>/);
    expect(h).toMatch(/aria-selected="false" [^>]*tabindex="-1"/);
  });
});

describe('ficha del panel con error de carga', () => {
  it('muestra el mensaje y "Reintentar" (EstadoCarga), no un panel en blanco', () => {
    const h = html(createElement(ReintentarCarga, { mensaje: 'No pudimos cargar la ficha.' }));
    expect(h).toContain('role="alert"');
    expect(h).toContain('No pudimos cargar la ficha.');
    expect(h).toContain(TEXTOS_ESTADO_CARGA.reintentar);
  });
});
