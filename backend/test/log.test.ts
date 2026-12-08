import { PostgrestError } from '@supabase/supabase-js';
import { Hono } from 'hono';
import { contextStorage, tryGetContext } from 'hono/context-storage';
import { requestId } from 'hono/request-id';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fallo } from '../src/adaptadores/supabase/comun.ts';
import type { AppEnv } from '../src/env.ts';
import { configurarLog, describirError, describirZod, lineaLog, log, sinDatosPersonales, type Nivel } from '../src/lib/log.ts';
import { z } from 'zod';

const UUID = '11111111-1111-4111-8111-111111111111';

/** Captura lo que escribe el logger (una línea JSON por evento). */
function capturar(): { nivel: Nivel; linea: Record<string, unknown> }[] {
  const escritas: { nivel: Nivel; linea: Record<string, unknown> }[] = [];
  configurarLog({ escribir: (nivel, linea) => escritas.push({ nivel, linea: JSON.parse(linea) as Record<string, unknown> }) });
  return escritas;
}

afterEach(() => {
  configurarLog({
    requestId: () => undefined,
    escribir: (nivel, linea) => (nivel === 'error' ? console.error(linea) : console.log(linea)),
  });
  vi.restoreAllMocks();
});

describe('logger JSON sin datos personales', () => {
  it('enmascara correos, cédulas, teléfonos, tokens y queries; conserva UUID, fechas y números cortos', () => {
    const texto = sinDatosPersonales(
      `ana.perez@correo.co cedula 1020300777 (1.020.300.777) tel 300 123 4567 Bearer abc.def ` +
        `eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJh https://x.co/a?t=secreto&cedula=1 ` +
        `id ${UUID} el 2026-12-07 status 500`,
    );
    expect(texto).not.toMatch(/ana\.perez|1020300777|1\.020\.300\.777|300 123 4567|eyJ|secreto/);
    expect(texto).toContain('[correo]');
    expect(texto).toContain('[número]');
    expect(texto).toContain('[token]');
    expect(texto).toContain('https://x.co/a?[…]');
    expect(texto).toContain(UUID);
    expect(texto).toContain('2026-12-07');
    expect(texto).toContain('status 500');
  });

  it('una línea por evento: nivel, evento, requestId y campos simples (sin undefined; no pisa nivel/evento)', () => {
    configurarLog({ requestId: () => 'req-1' });
    expect(lineaLog('warn', 'prueba', { a: 1, b: undefined, nivel: 'x', evento: 'y', c: null })).toEqual({
      nivel: 'warn',
      evento: 'prueba',
      requestId: 'req-1',
      a: 1,
      c: null,
    });
    const escritas = capturar();
    log.error('db_error', { operacion: 'trabajadores.crear', detalle: 'Key (cedula)=(123456789) already exists' });
    expect(escritas).toEqual([
      {
        nivel: 'error',
        linea: {
          nivel: 'error',
          evento: 'db_error',
          requestId: 'req-1',
          operacion: 'trabajadores.crear',
          detalle: 'Key (cedula)=([número]) already exists',
        },
      },
    ]);
  });

  it('describirError y describirZod: nombre, mensaje limpio y el campo, nunca el valor recibido', () => {
    expect(describirError(new TypeError('falló para juan@x.co'))).toEqual({ error: 'TypeError', detalle: 'falló para [correo]' });
    expect(describirError('texto')).toEqual({ error: 'string', detalle: 'texto' });
    const r = z.object({ cedula: z.string().max(3) }).safeParse({ cedula: '1020300777' });
    expect(r.success).toBe(false);
    if (!r.success) {
      const descrito = describirZod(r.error);
      expect(descrito.campo).toBe('cedula');
      expect(JSON.stringify(descrito)).not.toContain('1020300777');
    }
  });

  it('dentro de una petición, cada log lleva el X-Request-Id sin pasarlo de mano en mano', async () => {
    const escritas = capturar();
    configurarLog({ requestId: () => tryGetContext<AppEnv>()?.var.requestId });
    const app = new Hono<AppEnv>().use('*', requestId()).use('*', contextStorage());
    app.get('/x', (c) => {
      try {
        fallo('progreso.registrar', new PostgrestError({ code: 'XX000', message: 'boom', details: '', hint: '' }));
      } catch {
        return c.text('ok');
      }
      return c.text('no');
    });
    const res = await app.request('/x', { headers: { 'x-request-id': 'abc-123' } });
    expect(await res.text()).toBe('ok');
    expect(escritas.map((e) => e.linea)).toEqual([
      { nivel: 'error', evento: 'db_error', requestId: 'abc-123', operacion: 'progreso.registrar', codigo: 'XX000', detalle: 'boom' },
    ]);
  });
});
