import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Interruptor } from '@modules/admin/components/Interruptor';

const dibujar = (activo: boolean) =>
  renderToStaticMarkup(
    createElement(Interruptor, {
      id: 'categoria-1',
      nombre: 'Caídas',
      activo,
      textos: { activa: 'Activa', inactiva: 'Inactiva' },
      onCambiar: () => undefined,
    }),
  );

/** En una lista de categorías, "Activa" a secas no dice cuál es (y el `<label>` ganaba al texto oculto). */
describe('Interruptor', () => {
  it('se llama como lo que enciende, prendido o apagado', () => {
    for (const activo of [true, false]) {
      expect(dibujar(activo)).toContain(`role="switch" aria-checked="${activo}" aria-label="Caídas"`);
    }
  });

  it('el estado sigue escrito al lado y se puede tocar', () => {
    expect(dibujar(true)).toMatch(/<label for="categoria-1"[^>]*>Activa<\/label>/);
    expect(dibujar(false)).toMatch(/<label for="categoria-1"[^>]*>Inactiva<\/label>/);
  });
});
