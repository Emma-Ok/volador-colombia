import type { PlazoPersona } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { plazoContent } from '../src/modules/sst/data/plazo.data';
import { CLAVE_RECORDATORIO, hoyBogota, plazoAvisable, recordarHoy, textoBanner, yaRecordadoHoy } from '../src/modules/sst/lib/plazo';
import { plazoCapacitacionContent } from '../src/modules/admin/data/admin.plazoCapacitacion.data';
import { configDe, erroresPlazoCapacitacion, textoDias } from '../src/modules/admin/lib/plazoCapacitacion';

const plazo = (estado: PlazoPersona['estado'], diasRestantes: number | null, fechaLimite: string | null = '2026-12-20'): PlazoPersona => ({
  estado,
  diasRestantes,
  fechaLimite,
});

describe('banner del plazo en el recorrido', () => {
  it('solo por vencer o vencido, con el texto pedido', () => {
    expect(plazoAvisable(plazo('en_tiempo', 10))).toBeNull();
    expect(plazoAvisable(plazo('completado', -3))).toBeNull();
    expect(plazoAvisable(plazo('sin_plazo', null, null))).toBeNull();
    const porVencer = plazoAvisable(plazo('por_vencer', 3));
    expect(porVencer && textoBanner(porVencer, plazoContent)).toBe(
      'Te quedan 3 días para terminar tu capacitación (fecha límite 20/12/2026)',
    );
    const ultimo = plazoAvisable(plazo('por_vencer', 0));
    expect(ultimo && textoBanner(ultimo, plazoContent)).toBe(
      'Hoy es el último día para terminar tu capacitación (fecha límite 20/12/2026)',
    );
    const vencido = plazoAvisable(plazo('vencido', -2));
    expect(vencido && textoBanner(vencido, plazoContent)).toBe('Tu plazo venció el 20/12/2026. Termínala lo antes posible');
  });

  it('la ventana sale una vez por día (Bogotá) y solo guarda la fecha', () => {
    const datos = new Map<string, string>();
    const almacen = { getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => void datos.set(k, v) };
    const hoy = hoyBogota(new Date('2026-12-14T04:30:00Z')); // 23:30 del 13 en Bogotá
    expect(hoy).toBe('2026-12-13');
    expect(yaRecordadoHoy(almacen, hoy)).toBe(false);
    recordarHoy(almacen, hoy);
    expect(yaRecordadoHoy(almacen, hoy)).toBe(true);
    expect(yaRecordadoHoy(almacen, '2026-12-14')).toBe(false);
    expect([...datos]).toEqual([[CLAVE_RECORDATORIO, '2026-12-13']]);
    expect(yaRecordadoHoy(null, hoy)).toBe(false);
  });
});

describe('plazo en el panel', () => {
  const t = plazoCapacitacionContent.config;
  it('días vacíos = sin plazo; el aviso debe ser antes del plazo', () => {
    expect(configDe({ dias: '', aviso: '3' })).toEqual({ diasParaCompletar: null, avisoDiasAntes: 3 });
    expect(erroresPlazoCapacitacion({ dias: '20', aviso: '3' }, t)).toEqual({});
    expect(erroresPlazoCapacitacion({ dias: '3', aviso: '3' }, t)).toEqual({ aviso: t.avisoMayor });
    expect(erroresPlazoCapacitacion({ dias: '400', aviso: '3' }, t).dias).toBe('Escribe un número entre 1 y 365.');
    expect(erroresPlazoCapacitacion({ dias: '', aviso: '31' }, t).aviso).toBe('Escribe un número entre 1 y 30.');
  });

  it('texto de los días en la ficha', () => {
    const f = plazoCapacitacionContent.ficha;
    expect([5, 1, 0, -1, -4].map((n) => textoDias(n, f))).toEqual([
      'Faltan 5 días',
      'Falta 1 día',
      'Hoy es el último día',
      'Venció ayer',
      'Venció hace 4 días',
    ]);
  });
});
