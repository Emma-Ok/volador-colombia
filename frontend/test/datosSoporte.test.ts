import { AUTORIZACION_SALUD } from '@volador/shared/reglas';
import { describe, expect, it } from 'vitest';
import { contratistasContent } from '../src/modules/sst/data/contratistas.data';
import { DATOS_SOPORTE_VACIOS, armarMetadatos } from '../src/modules/sst/lib/datosSoporte';
import { SUBIDA_INICIAL, reducirSubida } from '../src/modules/sst/services/useSubidaDocumento';

const texts = contratistasContent.documentos.datos;
const ctx = { hoy: '2026-12-06', texts };

describe('datos que acompañan al soporte', () => {
  it('los demás documentos no llevan datos', () => {
    expect(armarMetadatos('cedula', '', DATOS_SOPORTE_VACIOS, ctx)).toEqual({ ok: true, metadatos: null });
  });

  it('ARL: exige la clase y una fecha que no sea futura', () => {
    expect(armarMetadatos('arl_afiliacion', '2026-12-01', DATOS_SOPORTE_VACIOS, ctx)).toEqual({ ok: false, error: texts.faltaClase });
    const datos = { ...DATOS_SOPORTE_VACIOS, claseRiesgo: 5 };
    expect(armarMetadatos('arl_afiliacion', '2026-12-07', datos, ctx)).toEqual({ ok: false, error: texts.fechaFutura });
    expect(armarMetadatos('arl_afiliacion', '2026-12-06', datos, ctx)).toEqual({
      ok: true,
      metadatos: { requisito: 'arl_afiliacion', claseRiesgo: 5, fechaExpedicion: '2026-12-06' },
    });
  });

  it('aptitud médica: tipo, concepto y autorización son obligatorios; envía la versión del texto', () => {
    const pedir = (cambio: object) => armarMetadatos('aptitud_medica', '2026-11-20', { ...DATOS_SOPORTE_VACIOS, ...cambio }, ctx);
    expect(pedir({})).toEqual({ ok: false, error: texts.faltaTipo });
    expect(pedir({ tipoExamen: 'ingreso' })).toEqual({ ok: false, error: texts.faltaConcepto });
    expect(pedir({ tipoExamen: 'ingreso', concepto: 'apto' })).toEqual({ ok: false, error: texts.faltaAutorizacion });
    expect(pedir({ tipoExamen: 'ingreso', concepto: 'apto', autoriza: true })).toMatchObject({
      ok: true,
      metadatos: { fechaExamen: '2026-11-20', autorizacion: { version: AUTORIZACION_SALUD.version } },
    });
  });

  it('al enviarse el soporte, el concepto y la autorización no quedan en el formulario', () => {
    const lleno = reducirSubida(SUBIDA_INICIAL, { tipo: 'datos', cambio: { concepto: 'no_apto', autoriza: true } });
    expect(lleno.datos).toMatchObject({ concepto: 'no_apto', autoriza: true });
    expect(reducirSubida(lleno, { tipo: 'enviado' }).datos).toEqual(DATOS_SOPORTE_VACIOS);
  });
});
