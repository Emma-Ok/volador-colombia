import { describe, expect, it } from 'vitest';
import { errorRangoFechas, type EventoReporte } from '@volador/shared';
import { adminReportesContent as texts } from '../src/modules/admin/data/admin.reportes.data';
import { filtrosReportesDesdeUrl, lineasDeEvento, reportesHref } from '../src/modules/admin/lib/reportes';
import { borradorDeGestion, cambiosDeGestion } from '../src/modules/admin/services/useReporteGestion';
import { mover, problemaCanal } from '../src/modules/admin/services/useConfigReportes';

const CATEGORIA = '00000000-0000-4000-8000-00000000000a';
const url = (query: string) => new URL(`https://portal.test/admin/reportes${query}`);

describe('filtros de los reportes en la URL', () => {
  it('lee los válidos e ignora los demás', () => {
    expect(
      filtrosReportesDesdeUrl(
        url(`?estado=abierto&tipo=acto&categoriaId=${CATEGORIA}&sede=Quibd%C3%B3&desde=2026-12-01&vencidos=1&pagina=3`),
      ),
    ).toEqual({
      estado: 'abierto',
      tipo: 'acto',
      categoriaId: CATEGORIA,
      sede: 'Quibdó',
      desde: '2026-12-01',
      hasta: undefined,
      vencidos: true,
      pagina: 3,
    });
    const invalidos = filtrosReportesDesdeUrl(url('?estado=otro&tipo=x&categoriaId=1&sede=+&desde=ayer&vencidos=si&pagina=-2'));
    expect(Object.values(invalidos).every((v) => v === undefined)).toBe(true);
  });

  it('el enlace conserva los filtros y omite lo que no filtra', () => {
    expect(reportesHref()).toBe('/admin/reportes');
    expect(reportesHref({ estado: 'en_gestion', sede: 'Quibdó', pagina: 2 })).toBe(
      '/admin/reportes?estado=en_gestion&sede=Quibd%C3%B3&pagina=2',
    );
  });
});

describe('rango de fechas de los filtros', () => {
  it('el aviso del navegador es el mismo de RangoFechas', () => {
    expect(errorRangoFechas({ desde: '2026-12-02', hasta: '2026-12-01' })).toBe(texts.lista.filtros.rangoInvalido);
  });
});

describe('gestión del reporte', () => {
  const reporte = {
    estado: 'en_gestion',
    responsable: { id: 'a1', nombre: 'Carolina', email: 'c@volador.test' },
    fechaCompromiso: '2026-12-20',
    accionCorrectiva: null,
  } as const;

  it('solo envía lo que cambió; un texto vacío borra el valor', () => {
    const base = borradorDeGestion(reporte);
    expect(cambiosDeGestion(reporte, base)).toEqual({});
    expect(cambiosDeGestion(reporte, { ...base, estado: 'cerrado', accionCorrectiva: ' Se aisló el cable ' })).toEqual({
      estado: 'cerrado',
      accionCorrectiva: 'Se aisló el cable',
    });
    expect(cambiosDeGestion(reporte, { ...base, responsableAdminId: '', fechaCompromiso: '', comentario: '  ' })).toEqual({
      responsableAdminId: null,
      fechaCompromiso: null,
    });
  });

  it('el historial se lee en español', () => {
    const evento = (e: Partial<EventoReporte>): EventoReporte => ({
      id: 'e1',
      tipo: 'estado',
      admin: null,
      comentario: null,
      antes: null,
      despues: null,
      fecha: '2026-12-10T15:00:00.000Z',
      ...e,
    });
    const lineas = (e: Partial<EventoReporte>) => lineasDeEvento(evento(e), 'Andrés', texts);
    expect(lineas({ tipo: 'creado' })).toEqual(['Reporte creado por Andrés']);
    expect(lineas({ antes: { estado: 'en_gestion' }, despues: { estado: 'cerrado' } })).toEqual(['Estado: En gestión → Cerrado']);
    expect(lineas({ tipo: 'asignacion', antes: { responsable: null }, despues: { responsable: 'Carolina' } })).toEqual([
      'Responsable: Sin asignar → Carolina',
    ]);
    expect(
      lineas({
        tipo: 'gestion',
        antes: { accionCorrectiva: null, fechaCompromiso: null },
        despues: { accionCorrectiva: 'Se aisló', fechaCompromiso: '2026-12-20' },
      }),
    ).toEqual(['Actualizó la acción correctiva', 'Fecha de compromiso: — → 20/12/2026']);
  });
});

describe('configuración de los reportes', () => {
  it('el canal externo exige una dirección https; el interno la acepta vacía', () => {
    const t = texts.config.canal;
    expect(problemaCanal('interno', '', t)).toBeNull();
    expect(problemaCanal('externo', ' ', t)).toBe(t.urlFalta);
    expect(problemaCanal('externo', 'http://forms.gle/x', t)).toBe(t.urlInvalida);
    expect(problemaCanal('externo', 'https://forms.gle/x', t)).toBeNull();
  });

  it('mueve una categoría sin perder ninguna', () => {
    expect(mover(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    expect(mover(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
  });
});
