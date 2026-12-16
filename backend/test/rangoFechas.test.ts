import { describe, expect, it } from 'vitest';
import { FiltrosReportesSchema, RangoFechas } from '@volador/shared';
import { errorRangoFechas } from '@volador/shared/reportes/rango-fechas';

const MENSAJE = 'Hasta no puede ser anterior a Desde';

describe('RangoFechas', () => {
  it('el mismo día y los posteriores son válidos', () => {
    expect(RangoFechas.safeParse({ desde: '2026-12-15', hasta: '2026-12-15' }).success).toBe(true);
    expect(RangoFechas.safeParse({ desde: '2026-12-31', hasta: '2027-01-01' }).success).toBe(true);
  });

  it('el día anterior no, con el error en "hasta"', () => {
    const r = RangoFechas.safeParse({ desde: '2026-12-15', hasta: '2026-12-14' });
    expect(r.error?.issues.map((i) => [i.path, i.message])).toEqual([[['hasta'], MENSAJE]]);
  });

  it('rechaza fechas que no existen', () => {
    expect(RangoFechas.safeParse({ desde: '2026-02-30', hasta: '2026-03-01' }).success).toBe(false);
  });

  it('con una sola fecha no hay rango que validar', () => {
    expect(errorRangoFechas({ desde: '2026-12-15' })).toBeNull();
    expect(errorRangoFechas({ hasta: '2026-12-15' })).toBeNull();
    expect(errorRangoFechas({ desde: '2026-12-15', hasta: '2026-12-14' })).toBe(MENSAJE);
  });
});

describe('filtros de reportes: usan el mismo rango', () => {
  it('al revés falla; una fecha inválida se sigue ignorando', () => {
    expect(FiltrosReportesSchema.safeParse({ desde: '2026-12-15', hasta: '2026-12-14' }).success).toBe(false);
    expect(FiltrosReportesSchema.parse({ desde: 'ayer', hasta: '2026-12-14' })).toMatchObject({ desde: undefined, hasta: '2026-12-14' });
  });
});
