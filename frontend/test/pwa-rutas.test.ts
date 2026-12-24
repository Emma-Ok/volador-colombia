import { describe, expect, it } from 'vitest';
import { clavePagina, esPaginaDeAudiencia, estrategiaDe, type Estrategia } from '../src/core/pwa/rutas';

const ORIGEN = 'https://portal.example';

function de(ruta: string, opciones: { readonly method?: string; readonly mode?: string } = {}): Estrategia['tipo'] {
  const url = new URL(ruta, ORIGEN);
  return estrategiaDe({ url, method: opciones.method ?? 'GET', mode: opciones.mode ?? 'cors', origen: ORIGEN }).tipo;
}
const pagina = (ruta: string) => de(ruta, { mode: 'navigate' });

describe('estrategiaDe: lo que nunca se guarda', () => {
  it('el panel (páginas y API) va a la red', () => {
    expect(pagina('/admin')).toBe('red');
    expect(pagina('/admin/trabajadores/1')).toBe('red');
    expect(de('/api/admin/resumen')).toBe('red');
    expect(de('/api/admin/formatos/archivo?t=x')).toBe('red');
  });

  it('POST, otro origen y API fuera de la lista van a la red', () => {
    expect(de('/api/sst/programa', { method: 'POST' })).toBe('red');
    expect(de('https://otro.example/api/sst/programa')).toBe('red');
    expect(de('/api/sst/cuenta')).toBe('red');
    expect(de('/api/sst/me')).toBe('red');
    expect(de('/api/sst/login')).toBe('red');
    expect(de('/api/publico/certificados/VC-2026-ABCDEFGH')).toBe('red');
  });

  it('el video nunca se guarda, aunque esté entre los archivos públicos', () => {
    expect(de('/images/induccion.mp4')).toBe('red');
    expect(de('/docs/sst/video.webm')).toBe('red');
    expect(de('/_astro/segmento.m4s')).toBe('red');
    expect(de('/images/stream/index.m3u8')).toBe('red');
  });

  it('el login y la verificación pública son solo red (con respaldo sin conexión)', () => {
    expect(pagina('/sst/ingresar')).toBe('pagina-red');
    expect(pagina('/verificar/VC-2026-ABCDEFGH')).toBe('pagina-red');
  });
});

describe('estrategiaDe: lo que se guarda', () => {
  it('archivos públicos', () => {
    expect(de('/_astro/client.abc.js')).toBe('estatico');
    expect(de('/icons/icon-192.png')).toBe('estatico');
    expect(de('/docs/sst/formato.pdf')).toBe('estatico');
    expect(de('/manifest.webmanifest')).toBe('estatico');
  });

  it('solo los archivos con hash se guardan sin confirmarlos con el servidor', () => {
    const conHash = (ruta: string) => estrategiaDe({ url: new URL(ruta, ORIGEN), method: 'GET', mode: 'cors', origen: ORIGEN });
    expect(conHash('/_astro/client.abc.js')).toEqual({ tipo: 'estatico', conHash: true });
    expect(conHash('/docs/sst/formato.pdf')).toEqual({ tipo: 'estatico', conHash: false });
  });

  it('páginas públicas y del recorrido', () => {
    expect(pagina('/')).toBe('pagina-publica');
    expect(pagina('/offline/')).toBe('pagina-publica');
    expect(pagina('/sst/actividad/abc')).toBe('pagina-usuario');
    expect(pagina('/contratistas/actividad/abc/')).toBe('pagina-usuario');
    expect(pagina('/sst/certificado')).toBe('pagina-usuario');
    expect(pagina('/sst/induccion')).toBe('pagina-usuario');
    expect(pagina('/contratistas/induccion')).toBe('pagina-usuario');
    expect(pagina('/sst')).toBe('entrada');
    expect(pagina('/contratistas/')).toBe('entrada');
  });

  it('datos y PDFs del recorrido', () => {
    expect(de('/api/sst/programa')).toBe('api-red-primero');
    expect(de('/api/contratistas/cursos/abc')).toBe('api-red-primero');
    expect(de('/api/sst/formatos/abc')).toBe('api-red-primero');
    expect(de('/api/sst/peligros/catalogo')).toBe('api-red-primero');
    expect(de('/api/contratistas/documentos')).toBe('api-red-primero');
    expect(de('/api/induccion/programa')).toBe('api-red-primero');
    expect(de('/api/induccion/cursos/abc')).toBe('api-red-primero');
    expect(de('/api/induccion/avisos')).toBe('red');
    expect(de('/api/induccion/certificados/IND-2026-ABCDEFGH/pdf')).toBe('pdf-swr');
    expect(de('/api/sst/formatos/abc/pdf?vista=1')).toBe('pdf-cache-primero');
    expect(de('/api/contratistas/archivos/abc')).toBe('pdf-cache-primero');
    expect(de('/api/sst/certificados/VC-2026-ABCDEFGH/pdf')).toBe('pdf-swr');
  });
});

describe('claves de página', () => {
  it('sin query ni barra final', () => {
    expect(clavePagina(new URL('/sst/actividad/abc/?empresa=VOLADOR', ORIGEN))).toBe(`${ORIGEN}/sst/actividad/abc`);
  });

  it('la última actividad es de su audiencia y no el certificado', () => {
    expect(esPaginaDeAudiencia(new URL('/sst/actividad/abc', ORIGEN), 'sst')).toBe(true);
    expect(esPaginaDeAudiencia(new URL('/sst/actividad/abc', ORIGEN), 'contratistas')).toBe(false);
    expect(esPaginaDeAudiencia(new URL('/sst/certificado', ORIGEN), 'sst')).toBe(false);
    expect(esPaginaDeAudiencia(new URL('/sst/induccion', ORIGEN), 'sst')).toBe(false);
  });
});
