import {
  apruebaIntento,
  minimoParaAprobar,
  opcionesEnSuGrupo,
  totalesDelIntento,
  tituloDeGrupo,
} from '@volador/shared/evaluaciones/calificar';
import { describe, expect, it } from 'vitest';

/** Reglas puras de `@volador/shared/evaluaciones/calificar` (las usan el servidor y el portal). */

const pregunta = (califica: boolean, puntos = 1) => ({ califica, puntos });
/** 12 preguntas de 1 punto, 2 sin calificación automática (como el SST-FOR-093). */
const DOCE_CON_DOS = [...Array.from({ length: 10 }, () => pregunta(true)), pregunta(false), pregunta(false)];

describe('totales y aprobación con preguntas que no califican', () => {
  it('el denominador excluye las que no califican', () => {
    expect(totalesDelIntento(DOCE_CON_DOS)).toEqual({ total: 12, calificable: 10 });
    expect(totalesDelIntento([pregunta(true, 20), pregunta(false, 20), pregunta(true, 60)])).toEqual({ total: 100, calificable: 80 });
  });

  it('mínimo 10 de 12 con 2 para revisar: 9/10 aprueba (108 ≥ 100) y 8/10 no (96 < 100)', () => {
    const t = totalesDelIntento(DOCE_CON_DOS);
    expect(apruebaIntento(10, 10, t)).toBe(true);
    expect(apruebaIntento(9, 10, t)).toBe(true);
    expect(apruebaIntento(8, 10, t)).toBe(false);
  });

  it('sin preguntas que no califiquen queda igual que antes (puntaje ≥ nota mínima)', () => {
    const doce = totalesDelIntento(Array.from({ length: 12 }, () => pregunta(true)));
    expect([9, 10, 12].map((p) => apruebaIntento(p, 10, doce))).toEqual([false, true, true]);
    const cien = { total: 100, calificable: 100 };
    expect([79, 80].map((p) => apruebaIntento(p, 80, cien))).toEqual([false, true]);
  });

  it('enteros: sin sorpresas del redondeo en el límite exacto de la proporción', () => {
    // 80 de 100 con 20 puntos para revisar: hace falta 64 de 80 (exactamente el 80 %).
    const t = { total: 100, calificable: 80 };
    expect(apruebaIntento(64, 80, t)).toBe(true);
    expect(apruebaIntento(63, 80, t)).toBe(false);
  });

  it('mínimo para aprobar sobre lo calificable: 9 de 10, o la nota mínima sin preguntas para revisar', () => {
    expect(minimoParaAprobar(10, totalesDelIntento(DOCE_CON_DOS))).toBe(9);
    expect(minimoParaAprobar(10, { total: 12, calificable: 12 })).toBe(10);
    expect(minimoParaAprobar(80, { total: 100, calificable: 80 })).toBe(64);
  });

  it('sin nada calificable nunca aprueba sola', () => {
    expect(apruebaIntento(0, 1, { total: 3, calificable: 0 })).toBe(false);
  });
});

describe('grupos', () => {
  const grupoDe = (id: string) => ({ a1: 'a', a2: 'a', b1: 'b' })[id];

  it('cada opción elegida va en su propio grupo', () => {
    expect(opcionesEnSuGrupo({ a: ['a1'], b: ['b1'] }, grupoDe)).toBe(true);
    expect(opcionesEnSuGrupo({ a: ['a1'], b: ['a2'] }, grupoDe)).toBe(false);
    expect(opcionesEnSuGrupo({ a: ['b1'], b: ['a1'] }, grupoDe)).toBe(false);
    expect(opcionesEnSuGrupo({ a: ['x'] }, grupoDe)).toBe(false);
  });

  it('título visible: el suyo o «Grupo N»', () => {
    expect(tituloDeGrupo('Obligación del trabajador', 0)).toBe('Obligación del trabajador');
    expect(tituloDeGrupo('  ', 1)).toBe('Grupo 2');
    expect(tituloDeGrupo(undefined, 0)).toBe('Grupo 1');
  });
});
