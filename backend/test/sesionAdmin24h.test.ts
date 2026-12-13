import { SESION_ADMIN_HORAS, SesionAdminEstado, sesionAdminVigente } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { createServices } from '../src/aplicacion/index.ts';
import { ADMIN, CODIGO_OTP_VALIDO, CONFIG_PRUEBAS, crearRepositoriosEnMemoria, relojEn } from './fakes.ts';

/**
 * Sesión del panel de 24 h: la cookie `sst_admin` sobrevive al cierre del navegador (Max-Age) y el servidor corta la
 * sesión a las 24 h exactas desde que se validó el código, aunque la cookie siga en el navegador (o la editen).
 */

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };
const INICIO = '2026-12-05T15:00:00.000Z';
const MIN = 60;
const HORA = 60 * MIN;

const json = (body: unknown) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const conCookie = (cookie: string, init: RequestInit = {}) => ({ ...init, headers: { cookie } });

function montar() {
  const reloj = relojEn(INICIO);
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  const app = createApp(() => services);
  const request = (path: string, init?: RequestInit) => app.request(path, init, ENV);
  async function login() {
    await request('/api/admin/login/solicitar', json({ email: ADMIN.email }));
    const res = await request('/api/admin/login/verificar', json({ email: ADMIN.email, codigo: CODIGO_OTP_VALIDO }));
    const setCookie = res.headers.get('set-cookie') ?? '';
    return { res, setCookie, cookie: setCookie.split(';')[0] ?? '' };
  }
  return { request, login, reloj, memoria };
}

/** La respuesta borra `sst_admin` (Max-Age=0 y valor vacío). */
const borraCookie = (res: Response) => /^sst_admin=;.*Max-Age=0/.test(res.headers.get('set-cookie') ?? '');

describe('sesionAdminVigente (regla pura)', () => {
  const desde = new Date(INICIO);
  const mas = (segundos: number) => new Date(desde.getTime() + segundos * 1000);

  it('vigente justo al validar y a las 23:59', () => {
    expect(sesionAdminVigente(desde, desde)).toBe(true);
    expect(sesionAdminVigente(desde, mas(23 * HORA + 59 * MIN))).toBe(true);
  });

  it('vencida a las 24:00 exactas y a las 24:01', () => {
    expect(sesionAdminVigente(desde, mas(24 * HORA))).toBe(false);
    expect(sesionAdminVigente(desde, mas(24 * HORA + MIN))).toBe(false);
  });

  it('una hora de validación en el futuro o inválida no es confiable', () => {
    expect(sesionAdminVigente(mas(MIN), desde)).toBe(false);
    expect(sesionAdminVigente(new Date('no-es-fecha'), desde)).toBe(false);
  });

  it('acepta otro límite y el de la app es 24 h', () => {
    expect(SESION_ADMIN_HORAS).toBe(24);
    expect(sesionAdminVigente(desde, mas(2 * HORA), 1)).toBe(false);
  });
});

describe('sesión del panel de 24 h', () => {
  it('el código deja la cookie httpOnly, Secure, Lax con Max-Age de 24 h y audita admin_login sin tokens', async () => {
    const m = montar();
    const { res, setCookie } = await m.login();
    expect(res.status).toBe(200);
    expect(setCookie).toMatch(/^sst_admin=[\w-]{43};/);
    expect(setCookie).toMatch(/Max-Age=86400/);
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/Secure/);
    expect(setCookie).toMatch(/SameSite=Lax/);
    expect(setCookie).toMatch(/Path=\//);
    const entrada = m.memoria.auditoria.at(-1);
    expect(entrada).toMatchObject({ accion: 'admin_login', adminId: ADMIN.id, detalle: { metodo: 'codigo' } });
    expect(JSON.stringify(entrada)).not.toContain(setCookie.split(';')[0]?.split('=')[1] ?? 'x');
  });

  it('GET /auth/sesion: autenticado con correo, rol y expiración; sin cookie → autenticado false', async () => {
    const m = montar();
    const { cookie } = await m.login();
    const res = await m.request('/api/admin/auth/sesion', conCookie(cookie));
    expect(res.status).toBe(200);
    const cuerpo = SesionAdminEstado.parse(await res.json());
    expect(cuerpo).toEqual({ autenticado: true, email: ADMIN.email, rol: 'sst', expiraEn: '2026-12-06T15:00:00.000Z' });

    const sin = await m.request('/api/admin/auth/sesion');
    expect(sin.status).toBe(200);
    expect(await sin.json()).toEqual({ autenticado: false });
  });

  it('sigue entrando a las 23:59 (otro día, sin pedir código) y usar el panel no la alarga', async () => {
    const m = montar();
    const { cookie } = await m.login();
    m.reloj.avanzar(12 * HORA);
    expect((await m.request('/api/admin/me', conCookie(cookie))).status).toBe(200);
    m.reloj.avanzar(11 * HORA + 59 * MIN);
    expect((await m.request('/api/admin/me', conCookie(cookie))).status).toBe(200);
    m.reloj.avanzar(MIN);
    expect((await m.request('/api/admin/me', conCookie(cookie))).status).toBe(401);
  });

  it('24 h + 1 min → 401, borra la cookie y la sesión (aunque la fila no hubiera vencido)', async () => {
    const m = montar();
    const { cookie } = await m.login();
    // Simula una fila con expires_at alargado a mano: manda la hora de validación del código.
    for (const s of m.memoria.adminSesiones.values()) s.expiresAt = '2027-01-01T00:00:00.000Z';
    m.reloj.avanzar(24 * HORA + MIN);
    const res = await m.request('/api/admin/me', conCookie(cookie));
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ codigo: 'admin_no_autenticado' });
    expect(borraCookie(res)).toBe(true);
    expect(m.memoria.adminSesiones.size).toBe(0);

    const estado = await m.request('/api/admin/auth/sesion', conCookie(cookie));
    expect(await estado.json()).toEqual({ autenticado: false });
  });

  it('una cookie inventada o editada → 401 y la borra', async () => {
    const m = montar();
    await m.login();
    const res = await m.request('/api/admin/me', conCookie(`sst_admin=${'a'.repeat(43)}`));
    expect(res.status).toBe(401);
    expect(borraCookie(res)).toBe(true);
  });

  it('POST /auth/salir: borra la cookie y la sesión, audita admin_logout y luego pide código', async () => {
    const m = montar();
    const { cookie } = await m.login();
    const res = await m.request('/api/admin/auth/salir', conCookie(cookie, { method: 'POST' }));
    expect(res.status).toBe(204);
    expect(borraCookie(res)).toBe(true);
    expect(m.memoria.adminSesiones.size).toBe(0);
    const entrada = m.memoria.auditoria.at(-1);
    expect(entrada).toMatchObject({ accion: 'admin_logout', adminId: ADMIN.id, entidad: 'admin', detalle: {} });
    expect((await m.request('/api/admin/me', conCookie(cookie))).status).toBe(401);
    expect(await (await m.request('/api/admin/auth/sesion', conCookie(cookie))).json()).toEqual({ autenticado: false });
  });

  it('salir sin sesión → 204 sin auditoría; el alias /logout también cierra', async () => {
    const m = montar();
    const vacio = await m.request('/api/admin/auth/salir', { method: 'POST' });
    expect(vacio.status).toBe(204);
    expect(m.memoria.auditoria.some((a) => a.accion === 'admin_logout')).toBe(false);

    const { cookie } = await m.login();
    expect((await m.request('/api/admin/logout', conCookie(cookie, { method: 'POST' }))).status).toBe(204);
    expect((await m.request('/api/admin/me', conCookie(cookie))).status).toBe(401);
  });
});
