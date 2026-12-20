import type { PreguntaPublica } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import {
  alternar,
  aPayload,
  limpiarRespuesta,
  opcionesDelGrupo,
  respuestaCompleta,
  resumenRespuesta,
} from '../src/modules/sst/lib/evaluacion';

/** Pregunta por grupos en el portal: cada grupo muestra solo sus opciones y no se envía con una en el grupo ajeno. */

const PREGUNTA: PreguntaPublica = {
  id: '00000000-0000-4000-8000-000000000111',
  tipo: 'grupos',
  enunciado: 'Mencione una obligación del trabajador y una del empleador.',
  ayuda: null,
  seleccionar: null,
  grupos: [
    { id: 'trabajador', titulo: 'Obligación del trabajador', seleccionar: 1 },
    { id: 'empleador', titulo: '', seleccionar: 1 },
  ],
  califica: true,
  opciones: [
    { id: 't1', texto: 'Usar los EPP', grupo: 'trabajador' },
    { id: 't2', texto: 'Cumplir normas', grupo: 'trabajador' },
    { id: 'e1', texto: 'Capacitar', grupo: 'empleador' },
    { id: 'e2', texto: 'Entregar EPP', grupo: 'empleador' },
  ],
};

describe('grupos en el portal', () => {
  it('cada grupo muestra solo sus opciones', () => {
    expect(opcionesDelGrupo(PREGUNTA, 'trabajador').map((o) => o.id)).toEqual(['t1', 't2']);
    expect(opcionesDelGrupo(PREGUNTA, 'empleador').map((o) => o.id)).toEqual(['e1', 'e2']);
  });

  it('sin el grupo de cada opción (servidor anterior) muestra todas', () => {
    const vieja = { ...PREGUNTA, opciones: PREGUNTA.opciones.map(({ id, texto }) => ({ id, texto })) };
    expect(opcionesDelGrupo(vieja, 'trabajador')).toHaveLength(4);
  });

  it('una de cada grupo queda completa y se envía por grupo', () => {
    const r = alternar(PREGUNTA, alternar(PREGUNTA, undefined, 't2', 'trabajador'), 'e1', 'empleador');
    expect(respuestaCompleta(PREGUNTA, r)).toBe(true);
    expect(aPayload(PREGUNTA, r)).toEqual({ preguntaId: PREGUNTA.id, grupos: { trabajador: ['t2'], empleador: ['e1'] } });
    expect(resumenRespuesta(PREGUNTA, r)).toBe('Obligación del trabajador: Cumplir normas · Grupo 2: Capacitar');
  });

  it('no deja marcar una opción en el grupo ajeno', () => {
    const r = alternar(PREGUNTA, alternar(PREGUNTA, undefined, 't1', 'trabajador'), 't2', 'empleador');
    expect(r).toEqual({ grupos: { trabajador: ['t1'], empleador: [] } });
    expect(respuestaCompleta(PREGUNTA, r)).toBe(false);
  });

  it('dos del mismo grupo (borrador viejo) no está completa y al limpiar se quita la del grupo ajeno', () => {
    const borrador = { grupos: { trabajador: ['t1'], empleador: ['t2'] } };
    expect(respuestaCompleta(PREGUNTA, borrador)).toBe(false);
    expect(limpiarRespuesta(PREGUNTA, borrador)).toEqual({ grupos: { trabajador: ['t1'], empleador: [] } });
  });
});
