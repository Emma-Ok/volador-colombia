import { describe, expect, it } from 'vitest';
import type { ReporteCreado } from '@volador/shared';
import { destinoTrasLogin, safeNextPath } from '../src/modules/sst/lib/capacitacion';
import { sstNav } from '../src/modules/sst/data/navigation.data';
import { destinoReporte, volverAlRecorrido } from '../src/modules/sst/lib/reportes';
import { reporteNuevoContent } from '../src/modules/sst/data/reporteNuevo.data';
import {
  erroresReporte,
  estadoInicial,
  payloadReporte,
  problemaFoto,
  reducirReporte,
  type AccionReporte,
  type CamposReporte,
} from '../src/modules/sst/services/reporteReducer';

const NUEVO = '/sst/reportes/nuevo';
const CREADO: ReporteCreado = {
  id: '00000000-0000-4000-8000-000000000001',
  consecutivo: 'RCI-0001',
  estado: 'abierto',
  creadoEn: '2026-12-10T15:00:00.000Z',
  tieneFoto: false,
};
const CAMPOS: CamposReporte = { tipo: 'acto', categoriaId: 'c1', lugar: ' Torre 3 ', sede: '  ', descripcion: 'Sin arnés' };
const aplicar = (...acciones: AccionReporte[]) => acciones.reduce(reducirReporte, estadoInicial('Quibdó'));

describe('destino del formulario de reportes', () => {
  it('next: permite el formulario (con su query), pero no otras rutas ni otros sitios', () => {
    expect(safeNextPath(NUEVO)).toBe(NUEVO);
    expect(safeNextPath(`${NUEVO}?empresa=VOLADOR`)).toBe(`${NUEVO}?empresa=VOLADOR`);
    expect(safeNextPath(`${NUEVO}/otra`)).toBeUndefined();
    expect(safeNextPath(`//evil.com${NUEVO}`)).toBeUndefined();
    expect(safeNextPath('/admin/reportes')).toBeUndefined();
  });

  it('tras el ingreso, las dos audiencias vuelven al formulario; el resto de /sst sigue siendo solo del trabajador', () => {
    expect(destinoTrasLogin(NUEVO, 'trabajador')).toBe(NUEVO);
    expect(destinoTrasLogin(NUEVO, 'contratista')).toBe(NUEVO);
    expect(destinoTrasLogin(`${NUEVO}?empresa=VOLADOR`, 'contratista')).toBe(`${NUEVO}?empresa=VOLADOR`);
    expect(destinoTrasLogin('/sst/actividad/1', 'contratista')).toBe('/contratistas');
  });

  it('"Reportar ahora": formulario del portal, dirección externa o, sin respuesta, el formulario', () => {
    expect(destinoReporte({ canal: 'interno', url: null, codigoEmpresa: 'VOLADOR' })).toEqual({
      href: `${NUEVO}?empresa=VOLADOR`,
      externo: false,
    });
    expect(destinoReporte({ canal: 'externo', url: 'https://forms.gle/x', codigoEmpresa: 'VOLADOR' })).toEqual({
      href: 'https://forms.gle/x',
      externo: true,
    });
    expect(destinoReporte(null)).toEqual({ href: NUEVO, externo: false });
  });
});

describe('formulario de reportes', () => {
  const { errores, foto } = reporteNuevoContent.form;

  it('arranca con la sede de la persona y exige todo menos la sede', () => {
    const inicial = estadoInicial('Quibdó');
    expect(inicial.campos.sede).toBe('Quibdó');
    expect(Object.keys(erroresReporte(inicial.campos, errores))).toEqual(['tipo', 'categoriaId', 'lugar', 'descripcion']);
    expect(erroresReporte(CAMPOS, errores)).toEqual({});
  });

  it('arma el cuerpo sin espacios sobrantes y con la sede vacía en null', () => {
    expect(payloadReporte(CAMPOS)).toEqual({ tipo: 'acto', categoriaId: 'c1', lugar: 'Torre 3', sede: null, descripcion: 'Sin arnés' });
    expect(payloadReporte({ ...CAMPOS, tipo: '' })).toBeNull();
  });

  it('un fallo conserva lo escrito y la clave; cambiar un campo la descarta (ya es otro reporte)', () => {
    const fallido = aplicar(
      { tipo: 'restaurar', campos: CAMPOS, clave: null },
      { tipo: 'enviando', clave: 'k1' },
      { tipo: 'fallo', error: 'Sin red' },
    );
    expect(fallido).toMatchObject({ fase: 'editando', campos: CAMPOS, clave: 'k1', error: 'Sin red' });
    const corregido = reducirReporte(fallido, { tipo: 'campo', campo: 'lugar', valor: 'Torre 4' });
    expect(corregido).toMatchObject({ clave: null, error: null, campos: { lugar: 'Torre 4' } });
  });

  it('si la foto no llega, el reporte sigue registrado y se puede reintentar', () => {
    const pendiente = aplicar({ tipo: 'subiendo', creado: CREADO }, { tipo: 'foto_fallo', error: 'Se perdió la señal' });
    expect(pendiente).toMatchObject({ fase: 'foto_pendiente', creado: CREADO, error: 'Se perdió la señal' });
    expect(reducirReporte(pendiente, { tipo: 'otro', sede: null })).toEqual(estadoInicial(null));
  });

  it('la foto debe ser JPG, PNG o WebP de hasta 5 MB', () => {
    expect(problemaFoto(new File(['x'], 'a.webp', { type: 'image/webp' }), foto)).toBeNull();
    expect(problemaFoto(new File(['x'], 'a.heic', { type: 'image/heic' }), foto)).toBe(foto.tipoInvalido);
    expect(problemaFoto(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'a.jpg', { type: 'image/jpeg' }), foto)).toBe(foto.demasiadoGrande);
  });
});

describe('volver desde la página de reportes', () => {
  it('el contratista vuelve a su ingreso; el trabajador y quien no tiene sesión, a la inducción', () => {
    expect(volverAlRecorrido('contratista')).toEqual({ href: '/contratistas', label: 'Volver a tu ingreso' });
    expect(volverAlRecorrido('trabajador')).toEqual({ href: '/sst', label: 'Volver a la inducción' });
    expect(volverAlRecorrido(undefined)).toEqual({ href: '/sst', label: 'Volver a la inducción' });
  });
});

it('la pestaña «Inducción» del contratista lleva al mismo recorrido que el enlace de volver', () => {
  const [induccion] = sstNav.items;
  expect(induccion.href).toBe('/sst');
  expect(induccion.porAudiencia.contratista).toEqual({ label: 'Tu ingreso', href: volverAlRecorrido('contratista').href });
});
