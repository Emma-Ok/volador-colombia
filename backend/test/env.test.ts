import { describe, expect, it } from 'vitest';
import { ErrorConfiguracion, leerEnv, type Env } from '../src/env.ts';

const BASE: Env = {
  SUPABASE_URL: 'https://abc.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'clave-de-prueba',
  PUBLIC_SITE_URL: 'http://localhost:4321',
};

describe('variables del Worker (zod al arrancar)', () => {
  it('acepta las obligatorias y deja pasar las opcionales tal cual', () => {
    const env = leerEnv({ ...BASE, VIDEO_PROVIDER: 'stream', CF_STREAM_VIDEO_ID: 'no-es-un-id' });
    expect(env).toMatchObject({ ...BASE, VIDEO_PROVIDER: 'stream', CF_STREAM_VIDEO_ID: 'no-es-un-id' });
  });

  it('valida una vez por objeto de bindings (el isolate reutiliza el mismo env)', () => {
    const bindings = { ...BASE };
    expect(leerEnv(bindings)).toBe(leerEnv(bindings));
  });

  it('falta o es inválida una obligatoria → ErrorConfiguracion con los nombres, nunca los valores', () => {
    const malo: Env = { ...BASE, SUPABASE_URL: 'no es url', SUPABASE_SERVICE_ROLE_KEY: '  ' };
    let error: unknown = null;
    try {
      leerEnv(malo);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ErrorConfiguracion);
    expect((error as ErrorConfiguracion).variables).toEqual(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']);
    expect((error as Error).message).not.toContain('no es url');
    const { PUBLIC_SITE_URL: _sinUrl, ...sinSitio } = BASE;
    expect(() => leerEnv(sinSitio as Env)).toThrow(/PUBLIC_SITE_URL/);
  });
});
