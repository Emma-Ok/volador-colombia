import { omitir, pareceCorreo, recortarFinal, sinBarraFinal } from '@volador/shared/utilidades';
import { describe, expect, it } from 'vitest';

/** Las expresiones regulares que estas funciones reemplazan: el resultado debe ser idéntico. */
const CORREO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const BARRAS = /\/+$/;

/** Todas las cadenas de hasta `largo` caracteres con ese alfabeto. */
function cadenas(alfabeto: readonly string[], largo: number): string[] {
  let nivel = [''];
  const todas = [''];
  for (let i = 0; i < largo; i += 1) {
    nivel = nivel.flatMap((s) => alfabeto.map((c) => s + c));
    todas.push(...nivel);
  }
  return todas;
}

describe('utilidades compartidas', () => {
  it('pareceCorreo acepta y rechaza lo mismo que la expresión regular', () => {
    const casos = cadenas(['a', '@', '.', ' ', '\n'], 6);
    expect(casos.filter((c) => pareceCorreo(c) !== CORREO.test(c))).toEqual([]);
    expect(pareceCorreo('persona@empresa.com.co')).toBe(true);
  });

  it('sinBarraFinal quita solo las del final', () => {
    expect(cadenas(['/', 'a', '\n'], 6).filter((c) => sinBarraFinal(c) !== c.replace(BARRAS, ''))).toEqual([]);
    expect(recortarFinal('///', (c) => c === '/')).toBe('');
  });

  it('no se degradan con textos largos', () => {
    const inicio = performance.now();
    sinBarraFinal(`${'/'.repeat(200_000)}a`);
    pareceCorreo(`a@${'.'.repeat(200_000)} `);
    expect(performance.now() - inicio).toBeLessThan(500);
  });

  it('omitir copia sin esas claves, conserva el orden y no toca el original', () => {
    const original = { a: 1, b: undefined, c: 3, d: 4 };
    expect(JSON.stringify(omitir(original, 'c'))).toBe('{"a":1,"d":4}');
    expect(Object.keys(omitir(original, 'a', 'd'))).toEqual(['b', 'c']);
    expect(original).toEqual({ a: 1, b: undefined, c: 3, d: 4 });
  });
});
