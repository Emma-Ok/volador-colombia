import { describe, expect, it } from 'vitest';
import { aplicarCabeceras, archivoHeaders, conNoTransform, rutasDePaginas } from '../src/core/security/cabeceras';

const OPCIONES = { conCsp: true, noindex: false } as const;

function respuesta(contentType: string, cacheControl?: string): Response {
  const headers = new Headers({ 'Content-Type': contentType });
  if (cacheControl) headers.set('Cache-Control', cacheControl);
  return new Response('x', { headers });
}

/** Bloque de `_headers` de una ruta: sus líneas indentadas hasta la línea en blanco. */
function bloque(archivo: string, ruta: string): string[] {
  const lineas = archivo.split('\n');
  const inicio = lineas.indexOf(ruta);
  if (inicio < 0) return [];
  const fin = lineas.indexOf('', inicio);
  return lineas.slice(inicio + 1, fin);
}

describe('conNoTransform: suma no-transform sin cambiar la política de caché', () => {
  it('lo agrega al final de la política existente', () => {
    expect(conNoTransform('private, no-store')).toBe('private, no-store, no-transform');
    expect(conNoTransform('public, max-age=0, must-revalidate')).toBe('public, max-age=0, must-revalidate, no-transform');
  });

  it('sin política queda solo no-transform; si ya está, no se repite', () => {
    expect(conNoTransform(null)).toBe('no-transform');
    expect(conNoTransform('  ')).toBe('no-transform');
    expect(conNoTransform('no-store, No-Transform')).toBe('no-store, No-Transform');
  });
});

describe('aplicarCabeceras: no-transform solo en HTML (Cloudflare no inyecta Web Analytics)', () => {
  it('HTML del Worker: conserva su Cache-Control y suma no-transform', () => {
    expect(aplicarCabeceras(respuesta('text/html; charset=utf-8', 'private, no-store'), OPCIONES).headers.get('Cache-Control')).toBe(
      'private, no-store, no-transform',
    );
    expect(aplicarCabeceras(respuesta('text/html'), OPCIONES).headers.get('Cache-Control')).toBe('no-transform');
  });

  it('JSON de la API y otros tipos: Cache-Control intacto', () => {
    expect(aplicarCabeceras(respuesta('application/json', 'no-store'), OPCIONES).headers.get('Cache-Control')).toBe('no-store');
    expect(aplicarCabeceras(respuesta('application/pdf'), OPCIONES).headers.get('Cache-Control')).toBeNull();
  });
});

describe('_headers de los estáticos', () => {
  const paginasHtml = rutasDePaginas(['index.html', 'privacidad/index.html', 'sst/reportes/index.html', '404.html']);

  it('rutasDePaginas: portada, cada página con y sin barra final, y el 404 sin y con .html', () => {
    expect(paginasHtml).toEqual(['/', '/404', '/404.html', '/privacidad', '/privacidad/', '/sst/reportes', '/sst/reportes/']);
  });

  it('la portada y las páginas llevan no-transform con la revalidación de siempre', () => {
    const archivo = archivoHeaders({ noindex: true, paginasHtml });
    for (const ruta of paginasHtml)
      expect(bloque(archivo, ruta)).toEqual(['  Cache-Control: public, max-age=0, must-revalidate, no-transform']);
  });

  it('los assets conservan su caché y la regla general no fija Cache-Control', () => {
    const archivo = archivoHeaders({ noindex: false, paginasHtml });
    expect(bloque(archivo, '/_astro/*')).toEqual(['  Cache-Control: public, max-age=31536000, immutable']);
    for (const ruta of ['/docs/*', '/icons/*', '/images/*'])
      expect(bloque(archivo, ruta)).toEqual(['  Cache-Control: public, max-age=86400']);
    expect(bloque(archivo, '/sw.js')).toEqual(['  Cache-Control: no-cache']);
    expect(bloque(archivo, '/*').some((linea) => linea.includes('Cache-Control'))).toBe(false);
  });
});
