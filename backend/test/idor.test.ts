import type { IntentoActivo } from '@volador/shared';
import { REGLAS_PROGRESO } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { createServices } from '../src/aplicacion/index.ts';
import {
  ACT,
  ADMIN,
  ADMIN_OTRA_EMPRESA,
  CATALOGO,
  CEDULA,
  CEDULA_OTRO,
  CODIGO,
  CODIGO_OTP_VALIDO,
  CONFIG_PRUEBAS,
  CURSO,
  CURSO_POLITICAS,
  OTRA_EMPRESA,
  OTRO_TRABAJADOR,
  TRABAJADOR,
  TRABAJADOR_OTRA_EMPRESA,
  crearRepositoriosEnMemoria,
  relojEn,
  respuestasPara,
  FECHA,
  fechaDe,
} from './fakes.ts';

/**
 * Autorización (IDOR): cada ruta de /api/sst y /api/admin con un recurso ajeno —de otro trabajador o de otra
 * empresa— responde 403/404 y no devuelve sus datos. Además: límite de logins fallidos, filtros inválidos y
 * tamaño del cuerpo.
 */

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };

const json = (body: unknown, cookie?: string, method = 'POST', extra: Record<string, string> = {}) => ({
  method,
  headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...extra },
  body: JSON.stringify(body),
});
const get = (cookie: string) => ({ headers: { cookie } });

function montar() {
  const reloj = relojEn('2026-12-05T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  const app = createApp(() => services);
  const request = (path: string, init?: RequestInit) => app.request(path, init, ENV);
  const cookieDe = (res: Response) => (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

  async function loginTrabajador(cedula: string, codigoEmpresa: string) {
    return cookieDe(await request('/api/sst/login', json({ cedula, fechaExpedicion: fechaDe(cedula), codigoEmpresa })));
  }
  async function loginAdmin(email: string) {
    await request('/api/admin/login/solicitar', json({ email }));
    return cookieDe(await request('/api/admin/login/verificar', json({ email, codigo: CODIGO_OTP_VALIDO })));
  }

  /** Trabajador 1 de VOLADOR con el programa completo y su certificado. */
  async function certificadoDeVolador(): Promise<string> {
    await memoria.aprobarEvaluacion(TRABAJADOR.id, CURSO.id);
    await memoria.completarVideo(TRABAJADOR.id, CURSO_POLITICAS.id);
    const cookie = await loginTrabajador(CEDULA, CODIGO);
    for (const id of [ACT.formato1, ACT.formato2]) await request(`/api/sst/actividades/${id}/completar`, json({}, cookie));
    const res = await request(
      `/api/sst/cursos/${CURSO.id}/peligros`,
      json(
        { cursoId: CURSO.id, area: 'Frente 3', actividad: 'Formaleta', items: [{ peligroId: CATALOGO[0]?.id, nivelPercibido: 'alto' }] },
        cookie,
      ),
    );
    const body = (await res.json()) as { certificadoCodigo?: string };
    if (!body.certificadoCodigo) throw new Error(`sin certificado: ${res.status}`);
    return body.certificadoCodigo;
  }

  return { ...memoria, request, loginTrabajador, loginAdmin, certificadoDeVolador };
}

/** Ninguna respuesta ajena puede contener datos del trabajador víctima. */
async function sinDatosDe(res: Response, ...datos: string[]) {
  const texto = await res.text();
  for (const dato of datos) expect(texto).not.toContain(dato);
}

describe('IDOR /api/sst: un trabajador no alcanza recursos de otro trabajador ni de otra empresa', () => {
  it('GET /cursos/:id de otra empresa → 404', async () => {
    const m = montar();
    const ajeno = await m.loginTrabajador(TRABAJADOR_OTRA_EMPRESA.cedula, OTRA_EMPRESA.codigo);
    const res = await m.request(`/api/sst/cursos/${CURSO.id}`, get(ajeno));
    expect(res.status).toBe(404);
    await sinDatosDe(res, CURSO.titulo);
  });

  it('POST /progreso sobre un curso de otra empresa → 404 y no crea progreso', async () => {
    const m = montar();
    const ajeno = await m.loginTrabajador(TRABAJADOR_OTRA_EMPRESA.cedula, OTRA_EMPRESA.codigo);
    const res = await m.request('/api/sst/progreso', json({ cursoId: CURSO.id, posicion: 5, delta: 5 }, ajeno));
    expect(res.status).toBe(404);
    expect([...m.progresos.values()].some((p) => p.trabajadorId === TRABAJADOR_OTRA_EMPRESA.id)).toBe(false);
  });

  it('POST /cursos/:id/intentos de otra empresa → 404', async () => {
    const m = montar();
    const ajeno = await m.loginTrabajador(TRABAJADOR_OTRA_EMPRESA.cedula, OTRA_EMPRESA.codigo);
    expect((await m.request(`/api/sst/cursos/${CURSO.id}/intentos`, json({}, ajeno))).status).toBe(404);
  });

  it('POST /intentos/:id/respuestas sobre el intento de otro trabajador → 403 y el intento sigue abierto', async () => {
    const m = montar();
    await m.completarVideo(OTRO_TRABAJADOR.id, CURSO.id);
    const victima = await m.loginTrabajador(CEDULA_OTRO, CODIGO);
    const intento = (await (await m.request(`/api/sst/cursos/${CURSO.id}/intentos`, json({}, victima))).json()) as IntentoActivo;

    for (const [cedula, codigo] of [
      [CEDULA, CODIGO],
      [TRABAJADOR_OTRA_EMPRESA.cedula, OTRA_EMPRESA.codigo],
    ] as const) {
      const atacante = await m.loginTrabajador(cedula, codigo);
      const res = await m.request(`/api/sst/intentos/${intento.intentoId}/respuestas`, json(respuestasPara(intento, 10), atacante));
      expect(res.status).toBe(403);
    }
    expect(m.intentos.find((i) => i.id === intento.intentoId)?.finalizadoAt ?? null).toBeNull();
  });

  it('POST /cursos/:id/peligros de otra empresa → 404', async () => {
    const m = montar();
    const ajeno = await m.loginTrabajador(TRABAJADOR_OTRA_EMPRESA.cedula, OTRA_EMPRESA.codigo);
    const res = await m.request(
      `/api/sst/cursos/${CURSO.id}/peligros`,
      json({ cursoId: CURSO.id, area: 'X', actividad: 'Y', items: [{ peligroId: CATALOGO[0]?.id, nivelPercibido: 'alto' }] }, ajeno),
    );
    expect(res.status).toBe(404);
    expect(m.identificaciones).toHaveLength(0);
  });

  it('GET /certificados/:codigo/pdf de otro trabajador (misma u otra empresa) → 403 sin el PDF', async () => {
    const m = montar();
    const codigo = await m.certificadoDeVolador();
    for (const [cedula, empresa] of [
      [CEDULA_OTRO, CODIGO],
      [TRABAJADOR_OTRA_EMPRESA.cedula, OTRA_EMPRESA.codigo],
    ] as const) {
      const atacante = await m.loginTrabajador(cedula, empresa);
      const res = await m.request(`/api/sst/certificados/${codigo}/pdf`, get(atacante));
      expect(res.status).toBe(403);
      expect(res.headers.get('content-type')).not.toContain('application/pdf');
    }
  });

  it('POST /actividades/:id/completar y GET /programa de otra empresa → 404', async () => {
    const m = montar();
    const ajeno = await m.loginTrabajador(TRABAJADOR_OTRA_EMPRESA.cedula, OTRA_EMPRESA.codigo);
    expect((await m.request(`/api/sst/actividades/${ACT.formato1}/completar`, json({}, ajeno))).status).toBe(404);
    const programa = await m.request('/api/sst/programa', get(ajeno));
    expect(programa.status).toBe(404);
    await sinDatosDe(programa, ACT.formato1);
    expect([...m.registrosActividad.values()].some((r) => r.trabajadorId === TRABAJADOR_OTRA_EMPRESA.id)).toBe(false);
  });

  it('GET /me y /cuenta solo devuelven al dueño de la cookie', async () => {
    const m = montar();
    const cookie = await m.loginTrabajador(CEDULA_OTRO, CODIGO);
    const me = await m.request('/api/sst/me', get(cookie));
    expect(await me.json()).toMatchObject({ trabajadorId: OTRO_TRABAJADOR.id });
    const cuenta = await m.request('/api/sst/cuenta', get(cookie));
    expect(await cuenta.json()).toEqual({ trabajador: { nombre: OTRO_TRABAJADOR.nombre, audiencia: 'trabajador' }, admin: null });
  });

  it('la cookie de admin no abre /api/sst (401) ni la del trabajador abre /api/admin (403)', async () => {
    const m = montar();
    const admin = await m.loginAdmin(ADMIN.email);
    const trabajador = await m.loginTrabajador(CEDULA, CODIGO);
    expect((await m.request('/api/sst/programa', get(admin))).status).toBe(401);
    expect((await m.request('/api/admin/resumen', get(trabajador))).status).toBe(403);
  });
});

describe('IDOR /api/admin: el admin de otra empresa no ve ni toca datos de VOLADOR', () => {
  it('GET/PATCH /trabajadores/:id y POST /reiniciar → 404 sin cambios', async () => {
    const m = montar();
    const otra = await m.loginAdmin(ADMIN_OTRA_EMPRESA.email);
    const url = `/api/admin/trabajadores/${TRABAJADOR.id}`;
    const detalle = await m.request(url, get(otra));
    expect(detalle.status).toBe(404);
    await sinDatosDe(detalle, TRABAJADOR.cedula, TRABAJADOR.nombre);
    expect((await m.request(url, json({ nombre: 'Cambiado' }, otra, 'PATCH'))).status).toBe(404);
    expect((await m.request(`${url}/reiniciar`, json({}, otra))).status).toBe(404);
    expect(m.trabajadores.find((t) => t.id === TRABAJADOR.id)?.nombre).toBe(TRABAJADOR.nombre);
  });

  it('POST /certificados/:codigo/revocar y GET /certificados/:codigo/pdf de otra empresa → 404', async () => {
    const m = montar();
    const codigo = await m.certificadoDeVolador();
    const otra = await m.loginAdmin(ADMIN_OTRA_EMPRESA.email);
    expect((await m.request(`/api/admin/certificados/${codigo}/revocar`, json({ motivo: 'Intento ajeno de revocar' }, otra))).status).toBe(
      404,
    );
    expect(m.certificados.find((c) => c.codigo === codigo)?.revocado).toBe(false);
    const pdf = await m.request(`/api/admin/certificados/${codigo}/pdf`, get(otra));
    expect(pdf.status).toBe(404);
    expect(pdf.headers.get('content-type')).not.toContain('application/pdf');
  });

  it('lista, resumen, consolidado, exportaciones y QR solo incluyen su empresa', async () => {
    const m = montar();
    await m.certificadoDeVolador();
    const otra = await m.loginAdmin(ADMIN_OTRA_EMPRESA.email);
    const victima = [TRABAJADOR.cedula, TRABAJADOR.nombre, OTRO_TRABAJADOR.cedula, OTRO_TRABAJADOR.nombre];

    const lista = await m.request('/api/admin/trabajadores', get(otra));
    expect(lista.status).toBe(200);
    await sinDatosDe(lista, ...victima);
    const resumen = await m.request('/api/admin/resumen', get(otra));
    expect(await resumen.json()).toMatchObject({ personas: 1, certificadosEmitidos: 0 });
    for (const ruta of ['/api/admin/peligros', '/api/admin/exportar/cumplimiento.csv', '/api/admin/exportar/peligros.csv']) {
      const res = await m.request(ruta, get(otra));
      expect(res.status).toBe(200);
      await sinDatosDe(res, ...victima, 'Frente 3', 'Formaleta');
    }
    const qr = await m.request('/api/admin/qr-acceso.svg', get(otra));
    expect(qr.headers.get('content-disposition')).toContain(`qr-acceso-${OTRA_EMPRESA.codigo.toLowerCase()}.svg`);
  });
});

describe('Endurecimiento de entradas', () => {
  it('login: tras demasiados fallos desde la misma IP responde 429, también con la cédula correcta', async () => {
    const m = montar();
    const ip = { 'cf-connecting-ip': '203.0.113.7' };
    for (let i = 0; i < REGLAS_PROGRESO.maxFallosLogin; i++) {
      const res = await m.request(
        '/api/sst/login',
        json({ cedula: String(900000 + i), fechaExpedicion: FECHA, codigoEmpresa: CODIGO }, undefined, 'POST', ip),
      );
      expect(res.status).toBe(401);
    }
    const bloqueado = await m.request(
      '/api/sst/login',
      json({ cedula: CEDULA, fechaExpedicion: FECHA, codigoEmpresa: CODIGO }, undefined, 'POST', ip),
    );
    expect(bloqueado.status).toBe(429);
    expect(bloqueado.headers.get('set-cookie')).toBeNull();
    // Otra IP no queda bloqueada.
    const otraIp = await m.request(
      '/api/sst/login',
      json({ cedula: CEDULA, fechaExpedicion: FECHA, codigoEmpresa: CODIGO }, undefined, 'POST', { 'cf-connecting-ip': '198.51.100.2' }),
    );
    expect(otraIp.status).toBe(200);
  });

  it('GET /api/admin/trabajadores con filtros inválidos → 400 (no 500)', async () => {
    const m = montar();
    const admin = await m.loginAdmin(ADMIN.email);
    const res = await m.request(`/api/admin/trabajadores?buscar=${'a'.repeat(200)}`, get(admin));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ codigo: 'datos_invalidos' });
  });

  it('cuerpos de más de 2 MB → 413 sin procesarlos', async () => {
    const m = montar();
    const enorme = JSON.stringify({ cedula: '1'.repeat(3 * 1024 * 1024), codigoEmpresa: CODIGO });
    const res = await m.request('/api/sst/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: enorme });
    expect(res.status).toBe(413);
  });

  it('códigos de certificado con forma inválida → 404 sin consultar', async () => {
    const m = montar();
    for (const codigo of ['x', "VC-2026-ABC'OR1=1", 'VC-2026-AAAAAAA0', '..%2F..%2Fetc']) {
      expect((await m.request(`/api/publico/certificados/${codigo}`)).status).toBe(404);
    }
  });
});
