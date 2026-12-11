import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PlazosPayloadSchema, type BandejaAvisos } from '@volador/shared';
import { PLAZOS_POR_DEFECTO } from '@volador/shared/reglas';
import { estrategiaDe } from '../src/core/pwa/rutas';
import { ConfigPlazos } from '../src/modules/admin/components/plazos/ConfigPlazos';
import { adminPlazosContent as textos } from '../src/modules/admin/data/admin.plazos.data';
import { filtrosDesdeUrl, listaHref, yaVencio } from '../src/modules/admin/lib/admin';
import { borradorPlazos, erroresPlazos, hayCambiosPlazos, plazosDe, type BorradorPlazos } from '../src/modules/admin/lib/plazos';
import { SIN_FILTROS } from '../src/modules/admin/services/usePersonasLista';
import { AvisosBandeja } from '../src/modules/sst/components/avisos/AvisosBandeja';
import { avisosContent } from '../src/modules/sst/data/avisos.data';
import { esBandejaAvisos } from '../src/modules/sst/lib/avisos';
import { safeNextPath } from '../src/modules/sst/lib/capacitacion';

const BASE = borradorPlazos(PLAZOS_POR_DEFECTO);
const con = (cambio: Partial<BorradorPlazos>): BorradorPlazos => ({ ...BASE, ...cambio });

describe('plazos del panel', () => {
  it('los valores por defecto se pueden guardar y sin tocar nada no hay cambios', () => {
    expect(erroresPlazos(BASE, textos)).toEqual({});
    expect(hayCambiosPlazos(PLAZOS_POR_DEFECTO, BASE)).toBe(false);
    expect(hayCambiosPlazos(PLAZOS_POR_DEFECTO, con({ refirmarFormatos: false }))).toBe(true);
  });

  it.each([
    ['vacío', { diasSinAvance: '' }, 'diasSinAvance'],
    ['decimal', { repetirCadaDias: '1.5' }, 'repetirCadaDias'],
    ['cero', { vigenciaMeses: '0' }, 'vigenciaMeses'],
    ['aviso más largo que la vigencia', { vigenciaMeses: '1', avisoVencimientoDias: '28' }, 'avisoVencimientoDias'],
  ] as const)('%s: marca el campo y el servidor también lo rechaza', (_, cambio, campo) => {
    const borrador = con(cambio);
    expect(Object.keys(erroresPlazos(borrador, textos))).toEqual([campo]);
    expect(PlazosPayloadSchema.safeParse(plazosDe(borrador)).success).toBe(false);
  });
});

describe('vencimiento en la lista', () => {
  it('el último día de vigencia todavía vale (hora de Bogotá)', () => {
    expect(yaVencio('2026-12-11', new Date('2026-12-12T04:59:00Z'))).toBe(false);
    expect(yaVencio('2026-12-11', new Date('2026-12-12T05:00:00Z'))).toBe(true);
  });

  it('"Por vencer" y "Vencido" van y vuelven por la URL', () => {
    for (const estado of ['por_vencer', 'vencido'] as const) {
      const url = new URL(listaHref({ ...SIN_FILTROS, estado }, 1), 'https://portal.example');
      expect(filtrosDesdeUrl(url).estado).toBe(estado);
    }
  });
});

describe('bandeja de la persona', () => {
  const aviso = (id: string, leidoEn: string | null): BandejaAvisos['items'][number] => ({
    id,
    evento: 'certificado_por_vencer',
    titulo: `Aviso ${id}`,
    mensaje: 'Tu certificado vence pronto.',
    enlace: '/sst',
    leidoEn,
    creadoEn: '2026-12-11T12:00:00Z',
  });
  const dibujar = (bandeja: BandejaAvisos) =>
    renderToStaticMarkup(createElement(AvisosBandeja, { bandeja, audiencia: 'trabajador', texts: avisosContent }));

  it('marca solo los que faltan por leer; vacía lo dice', () => {
    const html = dibujar({ items: [aviso('a', null), aviso('b', '2026-12-11T13:00:00Z')], noLeidos: 1 });
    expect(html.split(avisosContent.marcarLeido)).toHaveLength(2);
    expect(html).not.toContain(avisosContent.leerTodos);
    expect(dibujar({ items: [], noLeidos: 0 })).toContain(avisosContent.vacio);
  });

  it('la guarda rechaza un aviso con otra forma', () => {
    expect(esBandejaAvisos({ items: [aviso('a', null)], noLeidos: 1 })).toBe(true);
    expect(esBandejaAvisos({ items: [{ ...aviso('a', null), evento: 'otro' }], noLeidos: 1 })).toBe(false);
  });

  it('después de ingresar se vuelve a la bandeja', () => {
    for (const ruta of ['/sst/avisos', '/contratistas/avisos']) expect(safeNextPath(ruta)).toBe(ruta);
  });

  it('nunca se guarda en el celular', () => {
    const tipo = (ruta: string, mode: string) =>
      estrategiaDe({ url: new URL(ruta, 'https://p.example'), method: 'GET', mode, origen: 'https://p.example' }).tipo;
    expect(tipo('/sst/avisos', 'navigate')).toBe('pagina-red');
    expect(tipo('/api/sst/avisos', 'cors')).toBe('red');
  });
});

describe('pantalla de plazos', () => {
  it('muestra los cuatro plazos, el interruptor y no deja guardar sin cambios', () => {
    const html = renderToStaticMarkup(
      createElement(ConfigPlazos, { datos: { ...PLAZOS_POR_DEFECTO, actualizadoEn: null }, texts: textos }),
    );
    for (const { label } of Object.values(textos.campos)) expect(html).toContain(label);
    expect(html).toContain('role="switch" aria-checked="true"');
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
  });
});
