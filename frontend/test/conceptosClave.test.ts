import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ConceptoContenido, ConceptosClave } from '../src/modules/sst/components/ConceptosClave';
import { safetyConcepts } from '../src/modules/sst/data/concepts.data';
import type { SafetyConceptsSection } from '../src/modules/sst/domain/types';

const section: SafetyConceptsSection = safetyConcepts;

describe('conceptos clave del canal de reportes', () => {
  it('la página muestra una tarjeta por concepto, sin leer y sin el texto apilado', () => {
    const html = renderToStaticMarkup(createElement(ConceptosClave, { section }));
    expect(html.match(/data-concepto=/g)).toHaveLength(section.items.length);
    expect(html).not.toContain('data-leido');
    for (const c of section.items) {
      expect(html).toContain(c.term);
      expect(html).not.toContain(c.definition);
    }
  });

  it('el modal lleva el texto completo, tal cual', () => {
    for (const concepto of section.items) {
      const html = renderToStaticMarkup(createElement(ConceptoContenido, { concepto, examplesLabel: section.examplesLabel }));
      for (const texto of [concepto.definition, concepto.detail ?? '', ...(concepto.examples ?? [])]) expect(html).toContain(texto);
    }
  });
});
