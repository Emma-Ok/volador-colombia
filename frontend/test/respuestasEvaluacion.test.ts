import type { IntentoEvaluacionDetalle } from '@volador/shared';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { IntentoRespondido } from '@modules/admin/components/respuestas/IntentoRespondido';
import { respuestasEvaluacionTexts as texts } from '@modules/admin/data/admin.respuestas.data';
import { agruparPorModulo, isRespuestasPersona, textoReinicioAutomatico } from '@modules/admin/lib/respuestas';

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

describe('puntaje y grupos en la ficha', () => {
  const html = (i: IntentoEvaluacionDetalle) =>
    renderToStaticMarkup(createElement(IntentoRespondido, { intento: i, abierto: true, texts }));

  it('intento nuevo: «8 de 10 (2 para revisar)»; uno viejo, como se guardó', () => {
    expect(html({ ...intento('n', 'm1'), puntaje: 8, total: 10, paraRevisar: 2 })).toContain('8 de 10 (2 para revisar)');
    const viejo = html({ ...intento('v', 'm1'), puntaje: 8, total: 12, paraRevisar: null });
    expect(viejo).toContain('8 de 12');
    expect(viejo).not.toContain('para revisar');
  });

  it('grupos: cada opción dice su grupo y avisa si la persona la puso en otro', () => {
    const conGrupos: IntentoEvaluacionDetalle = {
      ...intento('g', 'm1'),
      respuestas: [
        {
          preguntaId: 'p11',
          orden: 11,
          tipo: 'grupos',
          enunciado: 'Una obligación del trabajador y una del empleador',
          opciones: [
            { id: 't1', texto: 'Cumplir normas', correcta: true, grupo: 'Obligación del trabajador' },
            { id: 't2', texto: 'Participar en capacitaciones', correcta: true, grupo: 'Obligación del trabajador' },
            { id: 'e1', texto: 'Capacitar', correcta: true, grupo: 'Obligación del empleador' },
          ],
          elegidasEnGrupo: { t1: 'Obligación del trabajador', t2: 'Obligación del empleador' },
          opcionElegidaId: null,
          opcionesElegidasIds: ['t1', 't2'],
          texto: null,
          acerto: false,
        },
      ],
    };
    const salida = html(conGrupos);
    expect(salida).toContain('Grupo: Obligación del empleador');
    expect(salida.match(/La puso en: Obligación del empleador/g)).toHaveLength(1);
  });
});

describe('aviso del reinicio automático en la ficha', () => {
  const ficha = {
    intentosIntro: 'recibe de nuevo sus {n} intentos',
    intentosIntroGeneral: 'recibe sus intentos de nuevo',
  };

  it('usa los intentos de la evaluación de su versión fijada', () => {
    expect(textoReinicioAutomatico(3, ficha)).toBe('recibe de nuevo sus 3 intentos');
    expect(textoReinicioAutomatico(20, ficha)).toBe('recibe de nuevo sus 20 intentos');
  });

  it('sin evaluación concreta, el texto general sin número', () => {
    expect(textoReinicioAutomatico(undefined, ficha)).toBe('recibe sus intentos de nuevo');
    expect(textoReinicioAutomatico(0, ficha)).toBe('recibe sus intentos de nuevo');
  });
});
