import { REGLAS_PROGRESO, posicionTrasSalto, velocidadPermitida } from '@volador/shared/reglas';
import { describe, expect, it } from 'vitest';

/** Reproductor sin adelantar (`useVideoProgress`): lógica pura compartida con el navegador. */
describe('reproductor: salto y velocidad', () => {
  it('saltar hacia adelante más allá de lo visto vuelve al máximo visto', () => {
    expect(posicionTrasSalto(300, 120)).toBe(120);
    expect(posicionTrasSalto(120 + REGLAS_PROGRESO.toleranciaAdelantarSeg + 0.1, 120)).toBe(120);
  });

  it('retroceder y moverse dentro de lo visto se permite', () => {
    expect(posicionTrasSalto(10, 120)).toBe(10);
    expect(posicionTrasSalto(0, 120)).toBe(0);
    expect(posicionTrasSalto(121, 120)).toBe(121);
  });

  it('la velocidad nunca pasa de 1×', () => {
    expect(velocidadPermitida(2)).toBe(1);
    expect(velocidadPermitida(1.25)).toBe(1);
    expect(velocidadPermitida(1)).toBe(1);
    expect(velocidadPermitida(0.75)).toBe(0.75);
    expect(velocidadPermitida(Number.NaN)).toBe(1);
    expect(velocidadPermitida(0)).toBe(1);
  });
});
