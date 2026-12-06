import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { createServices } from '../src/services/index.ts';
import { CEDULA, CODIGO, CURSO, TRABAJADOR, crearRepositoriosEnMemoria, relojEn } from './fakes.ts';

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado' };
const json = (body: unknown, cookie?: string) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
  body: JSON.stringify(body),
});

function montar() {
  const reloj = relojEn('2026-12-05T10:00:00.000Z');
  const { repos } = crearRepositoriosEnMemoria(reloj.ahora);
  const services = createServices(repos, reloj.ahora);
  const app = createApp(() => services);
  const request = (path: string, init?: RequestInit) => app.request(path, init, ENV);
  return { reloj, request };
}

async function login(request: ReturnType<typeof montar>['request'], cedula = '123.456.789') {
  const res = await request('/api/sst/login', json({ cedula, codigoEmpresa: ' volador ' }));
  const setCookie = res.headers.get('set-cookie') ?? '';
  return { res, setCookie, cookie: setCookie.split(';')[0] ?? '' };
}

describe('API /api/sst', () => {
  it('login: normaliza cédula y código, y fija una cookie httpOnly, Secure, SameSite=Lax, path=/', async () => {
    const { request } = montar();
    const { res, setCookie } = await login(request);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ nombre: TRABAJADOR.nombre });
    expect(setCookie).toMatch(/^sst_sesion=[\w-]{43};/);
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/Secure/);
    expect(setCookie).toMatch(/SameSite=Lax/);
    expect(setCookie).toMatch(/Path=\//);
    expect(setCookie).toMatch(/Max-Age=43200/);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('login: 404 con el mensaje para quien no está registrado', async () => {
    const { request } = montar();
    const res = await request('/api/sst/login', json({ cedula: '987654321', codigoEmpresa: CODIGO }));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: { code: 'no_registrado', message: 'No estás registrado, contacta al responsable SST' },
    });
  });

  it('login: 415 si no es JSON (sin CSRF por formularios de otro sitio)', async () => {
    const { request } = montar();
    const res = await request('/api/sst/login', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: JSON.stringify({ cedula: CEDULA, codigoEmpresa: CODIGO }),
    });
    expect(res.status).toBe(415);
  });

  it('rutas protegidas: 401 sin sesión', async () => {
    const { request } = montar();
    expect((await request('/api/sst/me')).status).toBe(401);
    expect((await request(`/api/sst/cursos/${CURSO.id}`)).status).toBe(401);
    expect((await request('/api/sst/progreso', json({ cursoId: CURSO.id, posicion: 5, delta: 5 }))).status).toBe(401);
  });

  it('me, curso y progreso con sesión; delta 100 → 400; logout invalida la sesión', async () => {
    const { request, reloj } = montar();
    const { cookie } = await login(request);
    const conCookie = { headers: { cookie } };

    expect(await (await request('/api/sst/me', conCookie)).json()).toMatchObject({ nombre: TRABAJADOR.nombre });

    const detalle = await request(`/api/sst/cursos/${CURSO.id}`, conCookie);
    expect(await detalle.json()).toMatchObject({ id: CURSO.id, duracionSeg: 100, progreso: { porcentaje: 0, completado: false } });

    reloj.avanzar(5);
    const ok = await request('/api/sst/progreso', json({ cursoId: CURSO.id, posicion: 5, delta: 5 }, cookie));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ cursoId: CURSO.id, segundosVistos: 5, maxPosicion: 5, porcentaje: 5, completado: false });

    reloj.avanzar(10);
    const trampa = await request('/api/sst/progreso', json({ cursoId: CURSO.id, posicion: 100, delta: 100 }, cookie));
    expect(trampa.status).toBe(400);

    expect((await request('/api/sst/cursos/no-es-uuid', conCookie)).status).toBe(404);

    const salida = await request('/api/sst/logout', { method: 'POST', headers: { cookie } });
    expect(salida.status).toBe(204);
    expect(salida.headers.get('set-cookie')).toMatch(/sst_sesion=;.*Max-Age=0/);
    expect((await request('/api/sst/me', conCookie)).status).toBe(401);
  });

});
