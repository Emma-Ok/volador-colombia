import { describe, expect, it } from 'vitest';
import type { ReglaNotificacion } from '@volador/shared';
import { borradorDe, erroresRegla, insertarVariable } from '../src/modules/admin/services/useReglaNotificacion';
import { filtrosNotificacionesDesdeUrl, notificacionesHref } from '../src/modules/admin/lib/notificaciones';

const REGLA: ReglaNotificacion = {
  id: '00000000-0000-4000-8000-000000000001',
  evento: 'reporte_riesgo_nuevo',
  activa: true,
  prioridad: 'alta',
  tituloPlantilla: 'Nuevo reporte: {nombre}',
  mensajePlantilla: '{nombre} ({sede}) en {curso}.',
  parametros: {},
  destinatarios: 'todos_sst',
  adminsDestino: [],
  updatedAt: '2026-12-09T00:00:00.000Z',
};

describe('editor de reglas de notificación', () => {
  it('la regla por defecto es válida; variables ajenas, vacíos y destinatarios sin elegir no', () => {
    const base = borradorDe(REGLA);
    expect(erroresRegla(base)).toEqual({});
    expect(erroresRegla({ ...base, tituloPlantilla: 'EPS: {eps}' }).tituloPlantilla).toContain('{eps}');
    expect(erroresRegla({ ...base, mensajePlantilla: '   ' }).mensajePlantilla).toBe('Este campo es obligatorio.');
    expect(erroresRegla({ ...base, destinatarios: 'especificos' }).adminsDestino).toBeDefined();
    expect(erroresRegla({ ...base, tituloPlantilla: 'x'.repeat(121) }).tituloPlantilla).toBe('Máximo 120 caracteres.');
  });

  it('inscripción estancada exige días entre 1 y 90', () => {
    const estancada = { ...borradorDe(REGLA), evento: 'inscripcion_estancada', mensajePlantilla: '{nombre}: {dias} días' } as const;
    expect(erroresRegla({ ...estancada, parametros: { dias: 7 } })).toEqual({});
    expect(erroresRegla({ ...estancada, parametros: { dias: 0 } }).dias).toBeDefined();
    expect(erroresRegla({ ...estancada, parametros: {} }).dias).toBeDefined();
  });

  it('insertar una variable en el cursor (o al final)', () => {
    expect(insertarVariable('Hola  ya', 'nombre', 5)).toEqual({ texto: 'Hola {nombre} ya', cursor: 13 });
    expect(insertarVariable('Hola', 'sede', null)).toEqual({ texto: 'Hola{sede}', cursor: 10 });
    expect(insertarVariable('Hola', 'sede', 99).texto).toBe('Hola{sede}');
  });
});

describe('filtros de la bandeja', () => {
  it('lee la URL ignorando valores inválidos y arma el enlace', () => {
    const url = (q: string) => new URL(`http://x/admin/notificaciones${q}`);
    expect(filtrosNotificacionesDesdeUrl(url('?noLeidas=1&prioridad=alta&pagina=3'))).toEqual({
      noLeidas: true,
      prioridad: 'alta',
      pagina: 3,
    });
    expect(filtrosNotificacionesDesdeUrl(url('?noLeidas=si&prioridad=urgente&pagina=-2'))).toEqual({
      noLeidas: undefined,
      prioridad: undefined,
      pagina: undefined,
    });
    expect(notificacionesHref({ noLeidas: true, prioridad: 'baja', pagina: 2 })).toBe(
      '/admin/notificaciones?noLeidas=1&prioridad=baja&pagina=2',
    );
    expect(notificacionesHref({})).toBe('/admin/notificaciones');
  });
});
