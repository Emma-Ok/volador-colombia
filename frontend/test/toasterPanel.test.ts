import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '../src');
const leer = (ruta: string) => readFileSync(join(SRC, ruta), 'utf8');
const archivos = (carpeta: string) =>
  readdirSync(join(SRC, carpeta), { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.(astro|tsx)$/.test(f))
    .map((f) => join(carpeta, f));

/** Sin un `<Toaster>` en la página, `toast()` no muestra nada; con dos, cada aviso sale repetido. */
describe('avisos (toasts) del panel', () => {
  it('el Toaster se monta una sola vez, en AdminShell', () => {
    const conToaster = [...archivos('modules/admin'), ...archivos('pages/admin')].filter((f) => leer(f).includes('<Toaster'));
    expect(conToaster).toEqual(['modules/admin/components/AdminShell.astro']);
    expect(leer('modules/admin/components/AdminShell.astro').match(/<Toaster client:load/g)).toHaveLength(1);
  });

  it('las páginas cuyas islas avisan usan AdminShell', () => {
    for (const pagina of ['index', 'contratistas/[id]', 'trabajadores/[id]']) {
      expect(leer(`pages/admin/${pagina}.astro`)).toContain('<AdminShell');
    }
  });
});
