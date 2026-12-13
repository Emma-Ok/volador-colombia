import type { IntentoEvaluacionDetalle } from '@volador/shared';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { IntentoRespondido } from '@modules/admin/components/respuestas/IntentoRespondido';
import { respuestasEvaluacionTexts as texts } from '@modules/admin/data/admin.respuestas.data';
import { agruparPorModulo, isRespuestasPersona } from '@modules/admin/lib/respuestas';

const intento = (intentoId: string, moduloId: string): IntentoEvaluacionDetalle => ({
  intentoId,
  moduloId,
  moduloTitulo: `Módulo ${moduloId}`,
  versionEvaluacion: 1,
  numeroIntento: 1,
  fecha: '2026-12-01T10:00:00.000Z',
  puntaje: 1,
  total: 1,
  aprobado: true,
  archivado: false,
  conDetalle: true,
  respuestas: [],
});

describe('respuestas de evaluaciones (panel)', () => {
  it('agrupa por módulo y conserva el orden recibido (más reciente primero)', () => {
    const grupos = agruparPorModulo([intento('a3', 'm1'), intento('b1', 'm2'), intento('a2', 'm1')]);
    expect(grupos.map((g) => [g.moduloId, g.intentos.map((i) => i.intentoId)])).toEqual([
      ['m1', ['a3', 'a2']],
      ['m2', ['b1']],
    ]);
  });

  it('isRespuestasPersona exige personaId e intentos', () => {
    expect(isRespuestasPersona({ personaId: 'x', intentos: [] })).toBe(true);
    expect(isRespuestasPersona({ intentos: [] })).toBe(false);
    expect(isRespuestasPersona(null)).toBe(false);
  });

  it('marca con texto la opción elegida y la correcta, y avisa del intento sin detalle', () => {
    const conDetalle: IntentoEvaluacionDetalle = {
      ...intento('a1', 'm1'),
      respuestas: [
        {
          preguntaId: 'p1',
          orden: 1,
          tipo: 'unica',
          enunciado: '¿Cuándo se reporta?',
          opciones: [
            { id: 'o1', texto: 'De inmediato', correcta: true },
            { id: 'o2', texto: 'Al final del día', correcta: false },
          ],
          opcionElegidaId: 'o2',
          opcionesElegidasIds: ['o2'],
          texto: null,
          acerto: false,
        },
      ],
    };
    const html = renderToStaticMarkup(createElement(IntentoRespondido, { intento: conDetalle, abierto: true, texts }));
    expect(html).toContain(`✗ ${texts.fallo}`);
    expect(html).toContain(`✗ ${texts.elegida}`);
    expect(html).toContain(`✓ ${texts.correcta}`);

    const viejo = renderToStaticMarkup(
      createElement(IntentoRespondido, { intento: { ...intento('a0', 'm1'), conDetalle: false }, abierto: false, texts }),
    );
    expect(viejo).toContain('Este intento es anterior al registro de respuestas.');
  });
});
