import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Audiencia } from '@volador/shared/reglas';
import { API_CONTRATISTAS, API_SST } from '@volador/shared/reglas';
import { AvisoOtraAudienciaView } from '@modules/sst/components/capacitacion/AvisoOtraAudiencia';
import { yaNoCorresponde } from '@core/pwa/rutas';
import { avisoOtraAudiencia } from '@modules/sst/lib/capacitacion';
import { loadPrograma } from '@modules/sst/services/capacitacionServer';

/**
 * Sesión de la otra audiencia (trabajador en `/contratistas` y contratista en `/sst`): el backend responde 403 (ver
 * backend/test/audiencias.test.ts) y la página lo explica en vez de redirigir.
 */

const { getFromApi } = vi.hoisted(() => ({ getFromApi: vi.fn<(path: string, from: Request) => Promise<Response>>() }));
// El Service Binding (`cloudflare:workers`) no existe fuera del Worker.
vi.mock('@core/api/apiBinding', () => ({ getFromApi, getPublicFromApi: getFromApi }));

const pintar = (seccion: Audiencia, estado: { saliendo?: boolean; error?: string } = {}) =>
  renderToStaticMarkup(
    createElement(AvisoOtraAudienciaView, {
      aviso: avisoOtraAudiencia(seccion, seccion === 'trabajador' ? '/sst' : '/contratistas'),
      saliendo: estado.saliendo ?? false,
      error: estado.error ?? null,
      onCambiarCuenta: () => undefined,
    }),
  );

describe('aviso de sección de la otra audiencia', () => {
  it('trabajador en /contratistas', () => {
    const html = pintar('contratista');
    expect(html).toContain('Esta sección es solo para contratistas.');
    expect(html).toContain('Ingresaste como trabajador de Volador.');
    expect(html).toContain('href="/sst"');
    expect(avisoOtraAudiencia('contratista', '/contratistas').ingresarHref).toBe('/sst/ingresar?next=%2Fcontratistas');
  });

  it('contratista en /sst', () => {
    const html = pintar('trabajador');
    expect(html).toContain('Esta sección es solo para trabajadores de Volador.');
    expect(html).toContain('Ingresaste como contratista.');
    expect(html).toContain('href="/contratistas"');
    expect(avisoOtraAudiencia('trabajador', '/sst/').ingresarHref).toBe('/sst/ingresar?next=%2Fsst');
  });

  it('trae los dos botones, un h1 que nombra la sección y el error como alerta', () => {
    for (const seccion of ['trabajador', 'contratista'] as const) {
      const html = pintar(seccion);
      expect(html).toContain('Volver a mi inducción');
      expect(html).toContain('Salir e ingresar con otra cuenta');
      expect(html).toContain('aria-labelledby="aviso-audiencia"');
      expect(html).toMatch(/<h1 id="aviso-audiencia"/);
      expect(html).not.toContain('role="alert"');
    }
    expect(pintar('trabajador', { error: 'Sin señal' })).toMatch(/role="alert"[^>]*>Sin señal/);
    expect(pintar('trabajador', { saliendo: true })).toMatch(/<button[^>]*disabled/);
  });
});

describe('loadPrograma: qué respuesta muestra el aviso', () => {
  const pagina = new Request('https://portal.example/contratistas');
  const responder = (status: number, codigo: string) =>
    getFromApi.mockResolvedValueOnce(Response.json({ codigo, mensaje: 'x' }, { status }));
  beforeEach(() => getFromApi.mockReset());

  it('403 audiencia_no_permitida → otra-audiencia, en los dos recorridos', async () => {
    for (const api of [API_SST, API_CONTRATISTAS]) {
      responder(403, 'audiencia_no_permitida');
      expect(await loadPrograma(pagina, api)).toEqual({ kind: 'otra-audiencia' });
      expect(getFromApi).toHaveBeenLastCalledWith(api.programa, pagina);
    }
  });

  it('sin sesión sigue pidiendo ingreso, y otro 403 no se confunde con la audiencia', async () => {
    responder(401, 'no_autenticado');
    expect(await loadPrograma(pagina)).toEqual({ kind: 'unauthenticated' });
    responder(403, 'otro');
    expect(await loadPrograma(pagina)).toEqual({ kind: 'unavailable' });
  });
});

describe('service worker: la copia guardada se olvida si la página ya no corresponde', () => {
  it('403 sí; 200 y un fallo pasajero del servidor no', () => {
    expect(yaNoCorresponde(new Response(null, { status: 403 }))).toBe(true);
    expect(yaNoCorresponde(new Response('ok'))).toBe(false);
    expect(yaNoCorresponde(new Response(null, { status: 503 }))).toBe(false);
  });
});
