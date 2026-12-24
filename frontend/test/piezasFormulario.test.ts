import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Aviso } from '@core/ui/molecules/Aviso';
import { Campo, type CampoProps } from '@core/ui/molecules/Campo';
import { Opcion } from '@core/ui/molecules/Opcion';

const campo = (props: Partial<CampoProps>) =>
  renderToStaticMarkup(
    createElement(Campo, { id: 'cargo', etiqueta: 'Cargo', children: (control) => createElement('input', control), ...props }),
  );

describe('Campo', () => {
  it('enlaza la etiqueta y, sin ayuda ni error, no describe nada', () => {
    const html = campo({});
    expect(html).toMatch(/<label for="cargo"[^>]*>Cargo<\/label>/);
    expect(html).toContain('<input id="cargo"');
    expect(html).not.toMatch(/ aria-\w+=/);
  });

  it('describe el control con la ayuda y el error', () => {
    const html = campo({ ayuda: 'Como en tu contrato.', error: 'Escribe tu cargo.' });
    expect(html).toContain('aria-invalid="true" aria-describedby="cargo-ayuda cargo-error"');
    expect(html).toMatch(/<p id="cargo-ayuda"[^>]*>Como en tu contrato\.<\/p>/);
    expect(html).toMatch(/<p id="cargo-error"[^>]*>Escribe tu cargo\.<\/p>/);
  });

  it('la ayuda va antes del control, salvo con ayudaAbajo', () => {
    const orden = (html: string) => html.indexOf('id="cargo-ayuda"') < html.indexOf('<input');
    expect(orden(campo({ ayuda: 'Ayuda' }))).toBe(true);
    expect(orden(campo({ ayuda: 'Ayuda', ayudaAbajo: true }))).toBe(false);
  });

  it('el error solo se anuncia si se pide', () => {
    expect(campo({ error: 'Falta' })).not.toContain('role="alert"');
    expect(campo({ error: 'Falta', anunciarError: true })).toContain('role="alert"');
  });
});

describe('Opcion', () => {
  it('es un radio o casilla nativo dentro de su etiqueta', () => {
    const html = renderToStaticMarkup(
      createElement(Opcion, { tipo: 'radio', name: 'nivel', value: 'a', checked: true, onChange: () => undefined, children: 'Alto' }),
    );
    expect(html).toMatch(
      /^<label[^>]*><input(?=[^>]*type="radio")(?=[^>]*name="nivel")(?=[^>]*checked="")[^>]*\/><span[^>]*>Alto<\/span><\/label>$/,
    );
  });
});

describe('Aviso', () => {
  it('pasa el role y los data-* al recuadro, y el icono es opcional', () => {
    const html = renderToStaticMarkup(createElement(Aviso, { role: 'status', icono: null, children: 'Sin señal' }));
    expect(html).toMatch(/^<div role="status"/);
    expect(html).not.toContain('<svg');
  });
});
