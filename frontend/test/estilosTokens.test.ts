import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cn } from '@core/lib/cn';
import { fieldControl } from '@core/ui/tokens';

const css = readFileSync(join(import.meta.dirname, '../src/core/styles/global.css'), 'utf8');

/** `--color-*: initial` borra la paleta de Tailwind: un token que apunte a un color sin definir queda transparente. */
describe('colores de global.css', () => {
  it('todo color que usa un token está definido', () => {
    const definidos = new Set(Array.from(css.matchAll(/^\s*(--color-[\w-]+):/gm), (m) => m[1]));
    const usados = Array.from(css.matchAll(/var\((--color-[\w-]+)\)/g), (m) => m[1]);
    expect(usados.length).toBeGreaterThan(0);
    expect(usados.filter((color) => !definidos.has(color))).toEqual([]);
  });
});

describe('fieldControl', () => {
  it('mide al menos 44px sin que cada uso ponga la altura', () => {
    expect(fieldControl.split(' ')).toContain('min-h-11');
  });

  it('un uso puede bajar el mínimo en escritorio sin perder los 44px del celular', () => {
    const clases = cn(fieldControl, 'h-11 desk:h-9 desk:min-h-9').split(' ');
    expect(clases).toEqual(expect.arrayContaining(['min-h-11', 'desk:min-h-9']));
  });
});
