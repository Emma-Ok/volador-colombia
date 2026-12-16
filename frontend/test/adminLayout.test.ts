import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Páginas del panel: sin `account` el header no tenía "Panel SST" y, en el celular, la hamburguesa abría un menú
 * lateral vacío (navItems={[]}). Toda página de `/admin/**` con `BaseLayout` pasa la cuenta (salvo la de paso del
 * enlace de ingreso, que redirige al instante), y el header no dibuja el menú del celular si no tiene nada dentro.
 */

const PAGINAS = fileURLToPath(new URL('../src/pages/admin', import.meta.url));
const HEADER = fileURLToPath(new URL('../src/core/navigation/Header.astro', import.meta.url));
/** Página de paso (meta refresh a /admin): no se ve. */
const SIN_CUENTA = new Set(['auth/confirmar.astro']);

function astros(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? astros(join(dir, e.name)) : e.name.endsWith('.astro') ? [join(dir, e.name)] : [],
  );
}

const conLayout = astros(PAGINAS)
  .map((ruta) => ({ nombre: relative(PAGINAS, ruta), fuente: readFileSync(ruta, 'utf8') }))
  .filter((p) => p.fuente.includes('<BaseLayout') && !SIN_CUENTA.has(p.nombre));

describe('páginas del panel: header con acceso al panel', () => {
  it('hay páginas del panel que revisar', () => {
    expect(conLayout.length).toBeGreaterThan(15);
  });

  it.each(conLayout.map((p) => [p.nombre, p.fuente] as const))('%s pasa la cuenta al layout', (_nombre, fuente) => {
    expect(fuente).toMatch(/<BaseLayout[^>]*\saccount=\{accountMenu\}/);
  });

  it('el header solo dibuja la hamburguesa y el menú del celular si tienen enlaces o cuenta', () => {
    const header = readFileSync(HEADER, 'utf8');
    expect(header).toContain('const conMenuMovil = items.length > 0 || Boolean(account);');
    expect(header.match(/\{conMenuMovil && \(/g)).toHaveLength(2);
  });
});
