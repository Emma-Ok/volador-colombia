import type { Actividad, InduccionResumen, Seccion } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { destinoTrasLogin, safeNextPath } from '../src/modules/sst/lib/capacitacion';
import { estadoAriaInduccion, posicionInduccion, puntoInduccion, textoEstadoInduccion } from '../src/modules/sst/lib/induccionGeneral';
import { seccionAbierta } from '../src/modules/sst/lib/programaVista';

/** La inducción general dentro del recorrido: la línea de estado del sidebar, el ítem abierto y los destinos de ingreso. */

const r = (paso: InduccionResumen['paso'], extra: Partial<InduccionResumen> = {}): InduccionResumen => ({
  paso,
  certificadoCodigo: null,
  ...extra,
});

describe('estado de «Inducción general» en el sidebar', () => {
  it('cada paso tiene su texto: Pendiente, Video N %, Evaluación, Identificación de peligros y el certificado', () => {
    expect(textoEstadoInduccion(r('pendiente'))).toBe('Pendiente');
    expect(textoEstadoInduccion(r('video', { porcentajeVideo: 40 }))).toBe('Video 40 %');
    expect(textoEstadoInduccion(r('evaluacion'))).toBe('Evaluación');
    expect(textoEstadoInduccion(r('peligros'))).toBe('Identificación de peligros');
    expect(textoEstadoInduccion(r('completada', { certificadoCodigo: 'IND-0003' }))).toBe('Certificado IND-0003');
  });

  it('solo el certificado marca el check; empezada es «en curso» y sin empezar, pendiente', () => {
    expect(puntoInduccion(r('completada', { certificadoCodigo: 'IND-0003' }))).toBe('done');
    expect(puntoInduccion(r('video', { porcentajeVideo: 10 }))).toBe('progress');
    expect(puntoInduccion(r('peligros'))).toBe('progress');
    expect(puntoInduccion(r('pendiente'))).toBe('pending');
    expect(estadoAriaInduccion(r('completada'))).toBe('Completada');
    expect(estadoAriaInduccion(r('evaluacion'))).toBe('En progreso');
    expect(estadoAriaInduccion(r('pendiente'))).toBe('Pendiente');
  });

  it('la sección abierta es la actividad, el certificado o la inducción', () => {
    expect(seccionAbierta({ kind: 'actividad', actividadId: 'abc' })).toBe('abc');
    expect(seccionAbierta({ kind: 'certificado' })).toBe('certificado');
    expect(seccionAbierta({ kind: 'induccion', datos: {} as never })).toBe('induccion');
  });
});

describe('lugar de «Inducción general» en el recorrido', () => {
  const seccion = (...tipos: Actividad['tipo'][]) => ({ actividades: tipos.map((tipo) => ({ tipo })) }) as unknown as Seccion;
  const formatos = seccion('formato', 'formato', 'formato');
  const modulos = seccion('modulo', 'modulo');

  it('trabajadores: formatos, inducción general y después los módulos', () => {
    expect(posicionInduccion([formatos, modulos])).toBe(1);
  });

  it('si el programa no empieza por formatos (contratistas), va de primera', () => {
    expect(posicionInduccion([modulos, formatos, seccion('documento')])).toBe(0);
    expect(posicionInduccion([seccion('formato', 'modulo'), modulos])).toBe(0);
  });

  it('sin módulos va al final, y sin secciones no falla', () => {
    expect(posicionInduccion([formatos])).toBe(1);
    expect(posicionInduccion([])).toBe(0);
  });
});

describe('ingreso hacia la inducción general', () => {
  it('next admite /induccion y las dos rutas nuevas', () => {
    expect(safeNextPath('/induccion')).toBe('/induccion');
    expect(safeNextPath('/sst/induccion')).toBe('/sst/induccion');
    expect(safeNextPath('/contratistas/induccion?empresa=VOLADOR')).toBe('/contratistas/induccion?empresa=VOLADOR');
    expect(safeNextPath('/sst/induccion/otra')).toBeUndefined();
  });

  it('cada persona vuelve a la inducción de su recorrido, con o sin la ruta ajena', () => {
    expect(destinoTrasLogin('/induccion', 'trabajador')).toBe('/sst/induccion');
    expect(destinoTrasLogin('/induccion', 'contratista')).toBe('/contratistas/induccion');
    expect(destinoTrasLogin('/sst/induccion', 'contratista')).toBe('/contratistas/induccion');
    expect(destinoTrasLogin('/contratistas/induccion', 'trabajador')).toBe('/sst/induccion');
    expect(destinoTrasLogin('/induccion?empresa=VOLADOR', 'contratista')).toBe('/contratistas/induccion?empresa=VOLADOR');
  });
});
