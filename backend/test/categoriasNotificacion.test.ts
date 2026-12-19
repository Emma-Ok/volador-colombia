import { describe, expect, it } from 'vitest';
import { EVENTOS_NOTIFICACION, EVENTOS_SISTEMA } from '@volador/shared/notificaciones-reglas';
import {
  CATEGORIAS_NOTIFICACION,
  categoriaDe,
  EVENTOS_CLASIFICADOS,
  eventosDeCategoria,
} from '@volador/shared/notificaciones/categorias-reglas';
import { CategoriaNotificacion } from '@volador/shared/notificaciones/categorias';

/** Tabs de la bandeja: cada evento que existe cae en una categoría conocida; uno desconocido, en `otras`. */
describe('categorías de notificaciones', () => {
  it.each([...EVENTOS_NOTIFICACION, ...EVENTOS_SISTEMA])('%s tiene categoría (distinta de otras)', (evento) => {
    const categoria = categoriaDe(evento);
    expect(CategoriaNotificacion.safeParse(categoria).success).toBe(true);
    expect(categoria).not.toBe('otras');
  });

  it('evento desconocido → otras', () => {
    expect(categoriaDe('evento_que_no_existe')).toBe('otras');
    expect(categoriaDe('')).toBe('otras');
    expect(categoriaDe('toString')).toBe('otras');
  });

  it('agrupación: reportes, capacitación, certificados y contratistas', () => {
    expect(eventosDeCategoria('reportes')).toEqual(['reporte_condicion_nuevo', 'reporte_riesgo_nuevo']);
    expect(eventosDeCategoria('capacitacion')).toEqual([
      'evaluacion_reprobada_max_intentos',
      'formato_firmado',
      'induccion_completada',
      'inscripcion_estancada',
      'asistencia_refuerzo',
    ]);
    expect(eventosDeCategoria('contratistas')).toEqual(['aptitud_medica_restriccion']);
    expect(eventosDeCategoria('certificados')).toHaveLength(4);
    expect(eventosDeCategoria('otras')).toEqual([]);
  });

  it('cada evento clasificado está en exactamente una categoría', () => {
    const todos = CATEGORIAS_NOTIFICACION.flatMap((c) => eventosDeCategoria(c));
    expect(todos.toSorted()).toEqual([...EVENTOS_CLASIFICADOS].toSorted());
    expect(new Set(todos).size).toBe(todos.length);
  });
});
