import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { createServices } from '../src/aplicacion/index.ts';
import type { IntentoActivo, ProgramaTrabajador } from '@volador/shared';
import {
  ACT,
  CATALOGO,
  CEDULA,
  CEDULA_OTRO,
  CODIGO,
  CONFIG_PRUEBAS,
  CURSO,
  CURSO_POLITICAS,
  OTRO_TRABAJADOR,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
  respuestasPara,
  fechaDe,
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
  const res = await request('/api/sst/login', json({ cedula, fechaExpedicion: fechaDe(cedula), codigoEmpresa: ' volador ' }));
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
    expect(setCookie).toMatch(/Max-Age=86400/);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('la sesión sigue abierta casi 24 h después de ingresar y termina al cumplirlas', async () => {
    const { reloj, request } = montar();
    const { cookie } = await login(request);
    reloj.avanzar(24 * 60 * 60 - 60);
    expect((await request('/api/sst/programa', { headers: { cookie } })).status).toBe(200);
    reloj.avanzar(61);
    expect((await request('/api/sst/programa', { headers: { cookie } })).status).toBe(401);
  });

  it('login: 415 si no es JSON (sin CSRF por formularios de otro sitio)', async () => {
    const { request } = montar();
    const res = await request('/api/sst/login', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: JSON.stringify({ cedula: CEDULA, fechaExpedicion: fechaDe(CEDULA), codigoEmpresa: CODIGO }),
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

  it('cuenta: siempre 200; nombre del trabajador con sesión y null sin ella', async () => {
    const { request } = montar();
    const anonimo = await request('/api/sst/cuenta');
    expect(anonimo.status).toBe(200);
    expect(await anonimo.json()).toEqual({ trabajador: null, admin: null });
    const { cookie } = await login(request);
    expect(await (await request('/api/sst/cuenta', { headers: { cookie } })).json()).toEqual({
      trabajador: { nombre: TRABAJADOR.nombre, audiencia: 'trabajador' },
      admin: null,
    });
  });

  it('programa: progreso real, formatos marcados en el servidor, automáticos y bloqueos', async () => {
    const { request } = montar();
    expect((await request('/api/sst/programa')).status).toBe(401);
    expect((await request(`/api/sst/actividades/${ACT.formato1}/completar`, json({}))).status).toBe(401);
    const { cookie } = await login(request);

    const inicial = (await (await request('/api/sst/programa', { headers: { cookie } })).json()) as ProgramaTrabajador;
    expect(inicial.progreso).toEqual({
      completadas: 0,
      total: 10,
      porcentaje: 0,
      siguienteActividadId: ACT.formato1,
      certificado: { disponible: false, codigo: null },
    });
    expect(inicial.programa.secciones.map((s) => s.nombre)).toEqual(['Formatos', 'Capacitación', 'Evaluación']);
    expect(inicial.estados.find((e) => e.actividadId === ACT.evaluacion)).toMatchObject({ bloqueada: true });

    const url = `/api/sst/actividades/${ACT.formato1}/completar`;
    expect((await request(url, { method: 'POST', headers: { cookie } })).status).toBe(415);
    expect((await request(url, json({ extra: 1 }, cookie))).status).toBe(400);
    const marcado = await request(url, json({}, cookie));
    expect(marcado.status).toBe(200);
    const despues = (await marcado.json()) as ProgramaTrabajador;
    expect(despues.progreso).toMatchObject({ completadas: 1, porcentaje: 10, siguienteActividadId: ACT.formato2 });
    // Idempotente.
    expect(((await (await request(url, json({}, cookie))).json()) as ProgramaTrabajador).progreso.completadas).toBe(1);

    const automatica = await request(`/api/sst/actividades/${ACT.video}/completar`, json({}, cookie));
    expect(automatica.status).toBe(409);
    expect(await automatica.json()).toMatchObject({ codigo: 'actividad_automatica' });
    expect((await request('/api/sst/actividades/aaaaaaaa-0000-4000-8000-999999999999/completar', json({}, cookie))).status).toBe(404);
    expect((await request('/api/sst/actividades/no-es-uuid/completar', json({}, cookie))).status).toBe(404);
  });

  /** Recorre todo el programa por la API (los videos se dan por vistos con el doble de pruebas). */
  async function completarPrograma(m: ReturnType<typeof montar>, cookie: string, trabajadorId: string) {
    for (const id of [ACT.formato1, ACT.formato2]) await m.request(`/api/sst/actividades/${id}/completar`, json({}, cookie));
    await m.completarVideo(trabajadorId, CURSO.id);
    await m.completarVideo(trabajadorId, CURSO_POLITICAS.id);
    const intento = (await (await m.request(`/api/sst/cursos/${CURSO.id}/intentos`, json({}, cookie))).json()) as IntentoActivo;
    const aprobado = await m.request(`/api/sst/intentos/${intento.intentoId}/respuestas`, json(respuestasPara(intento, 9), cookie));
    const peligros = await m.request(
      `/api/sst/cursos/${CURSO.id}/peligros`,
      json(
        { cursoId: CURSO.id, area: 'Frente 1', actividad: 'Excavación', items: [{ peligroId: CATALOGO[0]?.id, nivelPercibido: 'alto' }] },
        cookie,
      ),
    );
    return { intento, aprobado, peligros };
  }

  it('recorrido completo: evaluación sin respuestas correctas, peligros, certificado al completar todo, PDF y verificación', async () => {
    const m = montar();
    const { request } = m;
    const { cookie } = await login(request);
    const conCookie = { headers: { cookie } };
    const urlIntentos = `/api/sst/cursos/${CURSO.id}/intentos`;

    expect((await request(urlIntentos, json({}))).status).toBe(401);
    const pendiente = await request(urlIntentos, json({}, cookie));
    expect(pendiente.status).toBe(409);
    expect(await pendiente.json()).toMatchObject({ codigo: 'video_pendiente' });
    // Sin `Content-Type: application/json` → 415 (defensa CSRF).
    expect((await request(urlIntentos, { method: 'POST', headers: { cookie } })).status).toBe(415);

    const { intento, aprobado, peligros } = await completarPrograma(m, cookie, TRABAJADOR.id);
    expect(intento.preguntas).toHaveLength(10);
    expect(JSON.stringify(intento)).not.toMatch(/es_correcta|esCorrecta|correcta/i);
    const resultado = await aprobado.json();
    expect(JSON.stringify(resultado)).not.toMatch(/correcta/i);
    // Al aprobar faltaba la identificación de peligros: aún sin certificado.
    expect(resultado).toMatchObject({
      aprobado: true,
      puntaje: 9,
      total: 10,
      notaMinima: 8,
      debeReverVideo: false,
      certificadoCodigo: null,
    });
    expect(peligros.status).toBe(201);
    const codigo = ((await peligros.json()) as { certificadoCodigo: string }).certificadoCodigo;
    expect(codigo).toMatch(/^VC-2026-[A-HJ-NP-Z2-9]{8}$/);

    const programa = (await (await request('/api/sst/programa', conCookie)).json()) as ProgramaTrabajador;
    // 9 de 10: el enlace opcional no impide el certificado.
    expect(programa.progreso).toEqual({
      completadas: 9,
      total: 10,
      porcentaje: 90,
      siguienteActividadId: ACT.enlace,
      certificado: { disponible: true, codigo },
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
      curso: 'Inducción SG-SST · Proyecto Cobrasco',
      empresa: 'Volador Colombia SAS',
      fecha: '2026-12-05',
      revocadoFecha: null,
      venceEl: '2027-12-04',
      empresaContratista: null,
    });
    expect((await request('/api/publico/certificados/VC-2026-ZZZZZZZZ')).status).toBe(404);
    expect((await request('/api/publico/certificados/no-existe')).status).toBe(404);
  });

  it('evaluación: intento ajeno → 403, PDF ajeno → 403, agotar intentos reinicia el video', async () => {
    const m = montar();
    const { request, completarVideo, progresos } = m;
    const duena = await login(request);
    const otra = await login(request, CEDULA_OTRO);
    await completarVideo(OTRO_TRABAJADOR.id, CURSO.id);
    await completarVideo(TRABAJADOR.id, CURSO.id);
    const urlIntentos = `/api/sst/cursos/${CURSO.id}/intentos`;

    const intento = (await (await request(urlIntentos, json({}, duena.cookie))).json()) as IntentoActivo;
    const ajeno = await request(`/api/sst/intentos/${intento.intentoId}/respuestas`, json(respuestasPara(intento, 10), otra.cookie));
    expect(ajeno.status).toBe(403);
    expect(await ajeno.json()).toMatchObject({ codigo: 'intento_ajeno' });

    const { peligros } = await completarPrograma(m, duena.cookie, TRABAJADOR.id);
    const { certificadoCodigo } = (await peligros.json()) as { certificadoCodigo: string };
    expect(certificadoCodigo).toMatch(/^VC-/);
    expect((await request(`/api/sst/certificados/${certificadoCodigo}/pdf`, { headers: { cookie: otra.cookie } })).status).toBe(403);

    let ultimo: unknown;
    for (let i = 0; i < 3; i++) {
      const propio = (await (await request(urlIntentos, json({}, otra.cookie))).json()) as IntentoActivo;
      ultimo = await (
        await request(`/api/sst/intentos/${propio.intentoId}/respuestas`, json(respuestasPara(propio, 2), otra.cookie))
      ).json();
    }
    expect(ultimo).toMatchObject({ aprobado: false, intentosRestantes: 0, debeReverVideo: true });
    expect(progresos.get(`${OTRO_TRABAJADOR.id}:${CURSO.id}`)).toMatchObject({ porcentaje: 0, completadoAt: null });
    expect((await request(urlIntentos, json({}, otra.cookie))).status).toBe(409);
  });
});
