import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { createServices } from '../src/services/index.ts';
import type { IntentoActivo } from '@volador/shared';
import {
  CEDULA,
  CEDULA_OTRO,
  CODIGO,
  CONFIG_PRUEBAS,
  CURSO,
  OTRO_TRABAJADOR,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
  respuestasPara,
} from './fakes.ts';

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };
const json = (body: unknown, cookie?: string) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
  body: JSON.stringify(body),
});

function montar() {
  const reloj = relojEn('2026-12-05T10:00:00.000Z');
  const { repos, completarVideo, progresos } = crearRepositoriosEnMemoria(reloj.ahora);
  const services = createServices(repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  const app = createApp(() => services);
  const request = (path: string, init?: RequestInit) => app.request(path, init, ENV);
  return { reloj, request, completarVideo, progresos };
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

  it('evaluación: estado, intento sin respuestas correctas, aprobar, PDF y verificación pública sin sesión', async () => {
    const { request, completarVideo } = montar();
    const { cookie } = await login(request);
    const conCookie = { headers: { cookie } };
    const urlIntentos = `/api/sst/cursos/${CURSO.id}/intentos`;

    expect((await request(`/api/sst/cursos/${CURSO.id}/estado`)).status).toBe(401);
    expect((await request(urlIntentos, json({}))).status).toBe(401);
    expect(await (await request(`/api/sst/cursos/${CURSO.id}/estado`, conCookie)).json()).toEqual({
      video: 'pendiente',
      evaluacion: 'bloqueada',
      peligros: 'no_aplica',
      certificado: 'bloqueado',
      certificadoCodigo: null,
    });
    const pendiente = await request(urlIntentos, json({}, cookie));
    expect(pendiente.status).toBe(409);
    expect(await pendiente.json()).toMatchObject({ error: { code: 'video_pendiente' } });

    await completarVideo(TRABAJADOR.id, CURSO.id);
    // Sin `Content-Type: application/json` → 415 (defensa CSRF).
    expect((await request(urlIntentos, { method: 'POST', headers: { cookie } })).status).toBe(415);
    const abierto = await request(urlIntentos, json({}, cookie));
    expect(abierto.status).toBe(200);
    const cuerpo = await abierto.text();
    expect(cuerpo).not.toMatch(/es_correcta|esCorrecta|correcta/i);
    const intento = JSON.parse(cuerpo) as IntentoActivo;
    expect(intento.preguntas).toHaveLength(10);

    const urlRespuestas = `/api/sst/intentos/${intento.intentoId}/respuestas`;
    const respuesta = await request(urlRespuestas, json(respuestasPara(intento, 9), cookie));
    expect(respuesta.status).toBe(200);
    const resultado = (await respuesta.json()) as { certificadoCodigo: string };
    expect(resultado).toMatchObject({ aprobado: true, puntaje: 9, total: 10, notaMinima: 8, debeReverVideo: false });
    const codigo = resultado.certificadoCodigo;
    expect(codigo).toMatch(/^VC-2026-[A-HJ-NP-Z2-9]{8}$/);

    expect(await (await request(`/api/sst/cursos/${CURSO.id}/estado`, conCookie)).json()).toMatchObject({
      evaluacion: 'aprobada',
      certificado: 'disponible',
      certificadoCodigo: codigo,
    });
    expect((await request(urlIntentos, json({}, cookie))).status).toBe(409);

    const pdf = await request(`/api/sst/certificados/${codigo}/pdf`, conCookie);
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get('content-type')).toBe('application/pdf');
    expect(pdf.headers.get('content-disposition')).toBe(`attachment; filename="certificado-${CEDULA}.pdf"`);
    expect(new TextDecoder().decode((await pdf.arrayBuffer()).slice(0, 4))).toBe('%PDF');
    const vista = await request(`/api/sst/certificados/${codigo}/pdf?vista=1`, conCookie);
    expect(vista.headers.get('content-disposition')).toMatch(/^inline;/);
    expect((await request(`/api/sst/certificados/${codigo}/pdf`)).status).toBe(401);

    const publico = await request(`/api/publico/certificados/${codigo}`);
    expect(publico.status).toBe(200);
    expect(await publico.json()).toEqual({
      codigo,
      valido: true,
      nombre: TRABAJADOR.nombre,
      cedulaEnmascarada: '****6789',
      curso: CURSO.titulo,
      empresa: 'Volador Colombia SAS',
      fecha: '2026-12-05',
      revocadoFecha: null,
    });
    expect((await request('/api/publico/certificados/VC-2026-ZZZZZZZZ')).status).toBe(404);
    expect((await request('/api/publico/certificados/no-existe')).status).toBe(404);
  });

  it('evaluación: intento ajeno → 403, PDF ajeno → 403, agotar intentos reinicia el video', async () => {
    const { request, completarVideo, progresos } = montar();
    const duena = await login(request);
    const otra = await login(request, CEDULA_OTRO);
    await completarVideo(TRABAJADOR.id, CURSO.id);
    await completarVideo(OTRO_TRABAJADOR.id, CURSO.id);
    const urlIntentos = `/api/sst/cursos/${CURSO.id}/intentos`;

    const intento = (await (await request(urlIntentos, json({}, duena.cookie))).json()) as IntentoActivo;
    const ajeno = await request(`/api/sst/intentos/${intento.intentoId}/respuestas`, json(respuestasPara(intento, 10), otra.cookie));
    expect(ajeno.status).toBe(403);
    expect(await ajeno.json()).toMatchObject({ error: { code: 'intento_ajeno' } });

    const aprobado = await request(`/api/sst/intentos/${intento.intentoId}/respuestas`, json(respuestasPara(intento, 10), duena.cookie));
    const { certificadoCodigo } = (await aprobado.json()) as { certificadoCodigo: string };
    expect((await request(`/api/sst/certificados/${certificadoCodigo}/pdf`, { headers: { cookie: otra.cookie } })).status).toBe(403);

    let ultimo: unknown;
    for (let i = 0; i < 3; i++) {
      const propio = (await (await request(urlIntentos, json({}, otra.cookie))).json()) as IntentoActivo;
      ultimo = await (await request(`/api/sst/intentos/${propio.intentoId}/respuestas`, json(respuestasPara(propio, 2), otra.cookie))).json();
    }
    expect(ultimo).toMatchObject({ aprobado: false, intentosRestantes: 0, debeReverVideo: true });
    expect(progresos.get(`${OTRO_TRABAJADOR.id}:${CURSO.id}`)).toMatchObject({ porcentaje: 0, completadoAt: null });
    expect((await request(urlIntentos, json({}, otra.cookie))).status).toBe(409);
  });
});
