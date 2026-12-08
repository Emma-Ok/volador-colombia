import { Hono } from 'hono';
import { requestId } from 'hono/request-id';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, manejarError } from '../src/app.ts';
import { createServices } from '../src/aplicacion/index.ts';
import type { AppEnv } from '../src/env.ts';
import {
  AppError,
  ErrorConflicto,
  ErrorDemasiadoGrande,
  ErrorDemasiadosIntentos,
  ErrorInterno,
  ErrorNoAutenticado,
  ErrorNoEncontrado,
  ErrorServicioExterno,
  ErrorSinPermiso,
  ErrorTipoNoSoportado,
  ErrorValidacion,
  ErrorYaNoDisponible,
  errores,
} from '../src/dominio/errores.ts';
import { CONFIG_PRUEBAS, crearRepositoriosEnMemoria, relojEn } from './fakes.ts';

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };

/** App mínima con el manejador real: la ruta lanza lo que reciba. */
function appQueLanza(error: unknown) {
  const app = new Hono<AppEnv>();
  app.use('*', requestId());
  app.get('/x', () => {
    throw error;
  });
  app.onError(manejarError);
  return app;
}

/** Lo que el manejador escribió en `console.error`, ya parseado. */
function logsDe(espia: ReturnType<typeof vi.spyOn>): Record<string, unknown>[] {
  return espia.mock.calls.map((args: unknown[]) => JSON.parse(String(args[0])) as Record<string, unknown>);
}

afterEach(() => vi.restoreAllMocks());

describe('manejador de errores (app.onError)', () => {
  it('cada subclase de AppError fija su estado HTTP', () => {
    const casos: [AppError, number][] = [
      [new ErrorValidacion('a', 'a'), 400],
      [new ErrorNoAutenticado('a', 'a'), 401],
      [new ErrorSinPermiso('a', 'a'), 403],
      [new ErrorNoEncontrado('a', 'a'), 404],
      [new ErrorConflicto('a', 'a'), 409],
      [new ErrorYaNoDisponible('a', 'a'), 410],
      [new ErrorDemasiadoGrande('a', 'a'), 413],
      [new ErrorTipoNoSoportado('a', 'a'), 415],
      [new ErrorDemasiadosIntentos('a', 'a'), 429],
      [new ErrorInterno('a', 'a'), 500],
      [new ErrorServicioExterno('a', 'a'), 502],
    ];
    for (const [error, status] of casos) {
      expect(error.status, error.name).toBe(status);
      expect(error).toBeInstanceOf(AppError);
      expect(error).toBeInstanceOf(Error);
    }
    expect(errores.cedulaDuplicada()).toBeInstanceOf(ErrorConflicto);
    expect(errores.noAutenticado().name).toBe('ErrorNoAutenticado');
  });

  it('AppError → su estado y { codigo, mensaje }, sin log', async () => {
    const espia = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await appQueLanza(errores.intentoAjeno()).request('/x');
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ codigo: 'intento_ajeno', mensaje: 'Este intento de la evaluación no es tuyo.' });
    expect(res.headers.get('x-request-id')).toMatch(/^[\w-]+$/);
    expect(espia).not.toHaveBeenCalled();
  });

  it('error inesperado → 500 error_interno sin detalles, y un log JSON con el requestId de la respuesta', async () => {
    const espia = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await appQueLanza(new TypeError('columna secreta_interna no existe')).request('/x');
    expect(res.status).toBe(500);
    const cuerpo = await res.text();
    expect(JSON.parse(cuerpo)).toEqual({ codigo: 'error_interno', mensaje: 'No pudimos procesar la solicitud. Intenta de nuevo.' });
    expect(cuerpo).not.toContain('secreta_interna');
    const [log] = logsDe(espia);
    expect(log).toMatchObject({ nivel: 'error', evento: 'error_no_controlado', error: 'TypeError' });
    expect(log?.['requestId']).toBe(res.headers.get('x-request-id'));
  });

  it('conserva el X-Request-Id que trae la petición (correlación con el proxy del frontend)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await appQueLanza(new Error('x')).request('/x', { headers: { 'x-request-id': 'abc-123' } });
    expect(res.headers.get('x-request-id')).toBe('abc-123');
  });

  it('la app completa: ruta inexistente, cuerpo no JSON y sin sesión responden con la misma forma', async () => {
    const { repos } = crearRepositoriosEnMemoria(relojEn('2026-12-05T10:00:00.000Z').ahora);
    const app = createApp(() => createServices(repos, CONFIG_PRUEBAS));
    const noExiste = await app.request('/api/no-existe', {}, ENV);
    expect([noExiste.status, await noExiste.json()]).toEqual([404, { codigo: 'no_encontrado', mensaje: 'Recurso no encontrado.' }]);
    const sinJson = await app.request('/api/sst/login', { method: 'POST', body: 'cedula=1' }, ENV);
    expect(sinJson.status).toBe(415);
    expect(await sinJson.json()).toMatchObject({ codigo: 'tipo_no_soportado' });
    const sinSesion = await app.request('/api/sst/programa', {}, ENV);
    expect(sinSesion.status).toBe(401);
    expect(await sinSesion.json()).toMatchObject({ codigo: 'no_autenticado' });
    expect(sinSesion.headers.get('x-request-id')).toBeTruthy();
  });

  it('el middleware de sesión lanza el 401 y aun así borra la cookie inválida', async () => {
    const { repos } = crearRepositoriosEnMemoria(relojEn('2026-12-05T10:00:00.000Z').ahora);
    const app = createApp(() => createServices(repos, CONFIG_PRUEBAS));
    const res = await app.request('/api/sst/programa', { headers: { cookie: `sst_sesion=${'x'.repeat(43)}` } }, ENV);
    expect(res.status).toBe(401);
    expect(res.headers.get('set-cookie')).toMatch(/^sst_sesion=;.*Max-Age=0/);
  });
});
