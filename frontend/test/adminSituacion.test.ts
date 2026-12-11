import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ListaTrabajadores, SituacionPersona } from '@volador/shared';
import type { RolAdmin } from '@volador/shared/reglas';
import { PersonasLista } from '../src/modules/admin/components/PersonasLista';
import { SituacionCard } from '../src/modules/admin/components/SituacionCard';
import { filtrosDesdeUrl } from '../src/modules/admin/lib/admin';
import { SIN_FILTROS } from '../src/modules/admin/services/usePersonasLista';
import { reducirSituacion, SITUACION_INICIAL } from '../src/modules/admin/services/useSituacion';

const ACTIVA: SituacionPersona = { situacion: 'activo', fechaRetiro: null, motivoRetiro: null, retiradoPor: null, esPrueba: false };
const RETIRADA: SituacionPersona = {
  situacion: 'retirado',
  fechaRetiro: '2026-12-05',
  motivoRetiro: 'Terminó el contrato',
  retiradoPor: 'Responsable SST',
  esPrueba: false,
};
const ficha = (situacion: SituacionPersona, rol: RolAdmin = 'sst') =>
  renderToStaticMarkup(createElement(SituacionCard, { persona: { id: 'a', nombre: 'Ana Ruiz' }, situacion, rol }));

const FILA: ListaTrabajadores['filas'][number] = {
  id: 'a',
  cedula: '123',
  nombre: 'Ana Ruiz',
  cargo: null,
  tipo: 'Trabajador',
  empresaContratista: null,
  registradoEl: '2026-12-01',
  estado: 'completado',
  actividadesCompletadas: 1,
  actividadesTotal: 1,
  porcentajeVideo: 100,
  videoCompletado: true,
  intentosUsados: 1,
  mejorPuntaje: 9,
  totalPreguntas: 10,
  peligros: true,
  certificadoCodigo: null,
  certificadoFecha: null,
  certificadoRevocado: false,
  certificadoVenceEl: null,
  porVencer: false,
  ciclo: 1,
  sinFechaExpedicion: false,
  situacion: 'activo',
  fechaRetiro: null,
  motivoRetiro: null,
  esPrueba: false,
};
const lista = (filas: ListaTrabajadores['filas'], situacion: 'retirados' | 'prueba' | undefined) =>
  renderToStaticMarkup(
    createElement(PersonasLista, {
      inicial: { filas, total: filas.length, pagina: 1, porPagina: 20 },
      filtrosIniciales: { ...SIN_FILTROS, situacion },
    }),
  );

describe('ficha: situación de la persona', () => {
  it('activa: ofrece retirar; retirada: fecha, motivo, quién y reactivar', () => {
    expect(ficha(ACTIVA)).toContain('Retirar</');
    expect(ficha(ACTIVA)).not.toContain('Reactivar</');
    const html = ficha(RETIRADA);
    for (const texto of ['05/12/2026', 'Terminó el contrato', 'Responsable SST', 'Reactivar</']) expect(html).toContain(texto);
    expect(html).not.toContain('Retirar</');
  });

  it('el rol consulta ve la situación, sin botones', () => {
    for (const s of [ACTIVA, RETIRADA]) expect(ficha(s, 'consulta')).not.toContain('<button');
    expect(ficha(RETIRADA, 'consulta')).toContain('Terminó el contrato');
  });

  it('el diálogo no se cierra con el cambio en camino y un fallo conserva el motivo', () => {
    const abierto = reducirSituacion(SITUACION_INICIAL, { tipo: 'abrir', dialogo: 'retirar' });
    const escrito = reducirSituacion(abierto, { tipo: 'escribir', motivo: 'Renunció' });
    const enviando = reducirSituacion(escrito, { tipo: 'enviar' });
    expect(reducirSituacion(enviando, { tipo: 'cerrar' })).toBe(enviando);
    expect(reducirSituacion(enviando, { tipo: 'fallar', error: 'x' })).toMatchObject({
      dialogo: 'retirar',
      motivo: 'Renunció',
      error: 'x',
    });
    expect(reducirSituacion(escrito, { tipo: 'cerrar' })).toEqual(SITUACION_INICIAL);
  });
});

describe('lista: retiradas y de prueba', () => {
  it('muestra la insignia, la fecha y el motivo', () => {
    const html = lista([{ ...FILA, situacion: 'retirado', fechaRetiro: '2026-12-05', motivoRetiro: 'Renunció' }], 'retirados');
    expect(html).toContain('Retiro 05/12/2026 · Renunció');
    expect(html).toContain('>Retirada<');
    expect(lista([{ ...FILA, esPrueba: true }], 'prueba')).toContain('>Prueba<');
    expect(lista([FILA], undefined)).not.toContain('data-retiro');
  });

  it('sin filas explica qué lista está vacía; un valor desconocido en la URL se ignora', () => {
    expect(lista([], 'retirados')).toContain('No hay personas retiradas.');
    expect(lista([], 'prueba')).toContain('No hay cuentas de prueba.');
    expect(filtrosDesdeUrl(new URL('https://portal.test/admin?situacion=todos')).situacion).toBeUndefined();
  });
});
