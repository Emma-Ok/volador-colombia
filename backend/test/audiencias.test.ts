import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { AppError } from '../src/lib/errors.ts';
import { prepararImportacion } from '../src/services/adminService.ts';
import { createServices } from '../src/services/index.ts';
import {
  ADMIN,
  CEDULA,
  CEDULA_CONTRATISTA,
  CODIGO,
  CODIGO_OTP_VALIDO,
  CONFIG_PRUEBAS,
  CONTRATISTA,
  CTR,
  CURSO,
  CURSO_VISITANTES,
  EMPRESA,
  PROGRAMA,
  PROGRAMA_CONTRATISTAS,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  fechaDe,
  relojEn,
} from './fakes.ts';

/**
 * Audiencias (0012): el login es el mismo, pero después cada quien solo llama la API de su programa. Un
 * contratista recibe 403 en `/api/sst/*` del recorrido y un trabajador en `/api/contratistas/*` (IDOR en los dos
 * sentidos); además, los servicios no le sirven a nadie un curso del programa de la otra audiencia (404).
 */

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };

const json = (body: unknown, cookie?: string) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
  body: JSON.stringify(body),
});

function montar() {
  const reloj = relojEn('2026-12-06T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  const app = createApp(() => services);
  const request = (path: string, init?: RequestInit) => app.request(path, init, ENV);
  const cookieDe = (res: Response) => (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  async function login(cedula: string) {
    const res = await request('/api/sst/login', json({ cedula, fechaExpedicion: fechaDe(cedula), codigoEmpresa: CODIGO }));
    return { res, cookie: cookieDe(res), body: (await res.json()) as { audiencia: string } };
  }
  return { memoria, services, request, login, cookieDe };
}

const get = (cookie: string) => ({ headers: { cookie } });

describe('audiencias: login común y enrutamiento', () => {
  it('el login devuelve la audiencia de cada persona', async () => {
    const m = montar();
    expect((await m.login(CEDULA)).body.audiencia).toBe('trabajador');
    const contratista = await m.login(CEDULA_CONTRATISTA);
    expect(contratista.res.status).toBe(200);
    expect(contratista.body.audiencia).toBe('contratista');
    // `/me` es común: el frontend decide a dónde llevar.
    const me = await m.request('/api/sst/me', get(contratista.cookie));
    expect(await me.json()).toMatchObject({ trabajadorId: CONTRATISTA.id, audiencia: 'contratista' });
  });

  it('cada quien recibe el programa de su audiencia', async () => {
    const m = montar();
    const { cookie } = await m.login(CEDULA_CONTRATISTA);
    const res = await m.request('/api/contratistas/programa', get(cookie));
    expect(res.status).toBe(200);
    expect(((await res.json()) as { programa: { id: string } }).programa.id).toBe(PROGRAMA_CONTRATISTAS.id);
    const trabajador = await m.login(CEDULA);
    const sst = await m.request('/api/sst/programa', get(trabajador.cookie));
    expect(((await sst.json()) as { programa: { id: string } }).programa.id).toBe(PROGRAMA.id);
  });
});

describe('IDOR entre audiencias', () => {
  it('un contratista no puede llamar ningún endpoint del programa SST (403)', async () => {
    const m = montar();
    const { cookie } = await m.login(CEDULA_CONTRATISTA);
    const rutas: [string, RequestInit][] = [
      ['/api/sst/programa', get(cookie)],
      ['/api/sst/cursos', get(cookie)],
      [`/api/sst/cursos/${CURSO.id}`, get(cookie)],
      [`/api/sst/cursos/${CURSO_VISITANTES.id}`, get(cookie)],
      ['/api/sst/progreso', json({ cursoId: CURSO.id, posicion: 1, delta: 1 }, cookie)],
      [`/api/sst/cursos/${CURSO.id}/intentos`, json({}, cookie)],
      [`/api/sst/actividades/${CTR.modulo}/completar`, json({}, cookie)],
      ['/api/sst/peligros/catalogo', get(cookie)],
      [`/api/sst/formatos/${CTR.modulo}`, get(cookie)],
      ['/api/sst/certificados/VC-2026-ABCDEFGH/pdf', get(cookie)],
    ];
    for (const [ruta, init] of rutas) {
      const res = await m.request(ruta, init);
      expect(res.status, ruta).toBe(403);
      expect(((await res.json()) as { error: { code: string } }).error.code, ruta).toBe('audiencia_no_permitida');
    }
    // Nada se escribió con su sesión en el programa SST.
    expect(m.memoria.progresos.size).toBe(0);
  });

  it('un trabajador no puede llamar ningún endpoint del recorrido de contratistas (403)', async () => {
    const m = montar();
    const { cookie } = await m.login(CEDULA);
    const rutas: [string, RequestInit][] = [
      ['/api/contratistas/programa', get(cookie)],
      [`/api/contratistas/cursos/${CURSO_VISITANTES.id}`, get(cookie)],
      ['/api/contratistas/progreso', json({ cursoId: CURSO_VISITANTES.id, posicion: 1, delta: 1 }, cookie)],
      [`/api/contratistas/cursos/${CURSO_VISITANTES.id}/intentos`, json({}, cookie)],
      [`/api/contratistas/actividades/${CTR.modulo}/completar`, json({}, cookie)],
    ];
    for (const [ruta, init] of rutas) {
      const res = await m.request(ruta, init);
      expect(res.status, ruta).toBe(403);
    }
    expect(m.memoria.progresos.size).toBe(0);
  });

  it('sin sesión, las dos API responden 401', async () => {
    const m = montar();
    expect((await m.request('/api/sst/programa')).status).toBe(401);
    expect((await m.request('/api/contratistas/programa')).status).toBe(401);
  });

  it('en su propia API, nadie abre un curso del programa de la otra audiencia (404)', async () => {
    const m = montar();
    const contratista = await m.login(CEDULA_CONTRATISTA);
    const ajeno = await m.request(`/api/contratistas/cursos/${CURSO.id}`, get(contratista.cookie));
    expect(ajeno.status).toBe(404);
    const propio = await m.request(`/api/contratistas/cursos/${CURSO_VISITANTES.id}`, get(contratista.cookie));
    expect(propio.status).toBe(200);

    const trabajador = await m.login(CEDULA);
    expect((await m.request(`/api/sst/cursos/${CURSO_VISITANTES.id}`, get(trabajador.cookie))).status).toBe(404);
    expect((await m.request(`/api/sst/progreso`, json({ cursoId: CURSO_VISITANTES.id, posicion: 1, delta: 1 }, trabajador.cookie))).status).toBe(404);
    const cursos = (await (await m.request('/api/sst/cursos', get(trabajador.cookie))).json()) as { id: string }[];
    expect(cursos.map((c) => c.id)).not.toContain(CURSO_VISITANTES.id);
  });

  it('el servicio también aísla (defensa en profundidad)', async () => {
    const m = montar();
    const contratista = { trabajadorId: CONTRATISTA.id, empresaId: EMPRESA.id, audiencia: 'contratista' } as const;
    const trabajador = { trabajadorId: TRABAJADOR.id, empresaId: EMPRESA.id, audiencia: 'trabajador' } as const;
    await expect(m.services.programa.asegurarCurso(contratista, CURSO.id)).rejects.toBeInstanceOf(AppError);
    await expect(m.services.programa.asegurarCurso(trabajador, CURSO_VISITANTES.id)).rejects.toBeInstanceOf(AppError);
    await expect(m.services.programa.asegurarCurso(contratista, CURSO_VISITANTES.id)).resolves.toBeUndefined();
    await expect(m.services.programa.asegurarCurso(trabajador, CURSO.id)).resolves.toBeUndefined();
  });

  it('la pestaña Trabajadores del panel no lista contratistas', async () => {
    const m = montar();
    await m.request('/api/admin/login/solicitar', json({ email: ADMIN.email }));
    const cookie = m.cookieDe(await m.request('/api/admin/login/verificar', json({ email: ADMIN.email, codigo: CODIGO_OTP_VALIDO })));
    const lista = (await (await m.request('/api/admin/trabajadores', get(cookie))).json()) as { filas: { id: string }[] };
    expect(lista.filas.map((f) => f.id)).not.toContain(CONTRATISTA.id);
  });
});

describe('importación CSV con contratistas', () => {
  it('acepta tipo, empresa_contratista y nit; valida que vayan juntos y solo en contratistas', () => {
    const csv = [
      'cedula;nombre;cargo;tipo;empresa_contratista;nit',
      '7000000001;Ana Ruiz;Soldadora;Contratista;Perforaciones del Sur SAS;900.555.111-2',
      '7000000002;Beto Gil;Ayudante;contratista;Perforaciones del Sur SAS;900555111-2 ',
      '7000000003;Carla Paz;Auxiliar;Trabajador;Perforaciones del Sur SAS;900.555.111-2',
      '7000000004;Dora Luz;Técnica;Contratista;Sin NIT SAS;',
      '7000000005;Eva Mar;Técnica;Contratista;Mal NIT;ABC',
      '7000000006;Fito Paez;Técnico;Contratista;;',
    ].join('\n');
    const { validas, errores } = prepararImportacion(csv);
    expect(validas.map((v) => [v.cedula, v.tipo, v.empresaContratista?.nit ?? null])).toEqual([
      ['7000000001', 'Contratista', '900.555.111-2'],
      ['7000000002', 'Contratista', '900555111-2'],
      ['7000000006', 'Contratista', null],
    ]);
    expect(errores.map((e) => e.cedula)).toEqual(['7000000003', '7000000004', '7000000005']);
  });

  it('crea la empresa contratista una vez por NIT y la asocia al contratista', async () => {
    const m = montar();
    await m.request('/api/admin/login/solicitar', json({ email: ADMIN.email }));
    const cookie = m.cookieDe(await m.request('/api/admin/login/verificar', json({ email: ADMIN.email, codigo: CODIGO_OTP_VALIDO })));
    const csv = 'cedula,nombre,cargo,tipo,empresa_contratista,nit\n7000000011,Ana Ruiz,Soldadora,Contratista,Perforaciones del Sur SAS,900.555.111-2\n7000000012,Beto Gil,Ayudante,Contratista,Perforaciones Sur,900.555.111-2\n';
    const res = await m.request('/api/admin/trabajadores/importar', json({ csv }, cookie));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ creados: 2, errores: [] });
    expect(m.memoria.empresasContratistas).toHaveLength(1);
    expect(m.memoria.empresasContratistas[0]).toMatchObject({ nombre: 'Perforaciones del Sur SAS', nit: '900.555.111-2' });
    const ana = m.memoria.trabajadores.find((t) => t.cedula === '7000000011');
    expect(ana).toMatchObject({ tipo: 'Contratista', empresaContratistaId: m.memoria.empresasContratistas[0]?.id });
  });
});
