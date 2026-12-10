import type { ListaTrabajadores } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { AppError } from '../src/dominio/errores.ts';
import { aColumnasTrabajador, filaUpsertTrabajador } from '../src/adaptadores/supabase/acceso.ts';
import { prepararImportacion } from '../src/dominio/admin.ts';
import { actividadesEnOrden } from '../src/dominio/programa.ts';
import { createServices } from '../src/aplicacion/index.ts';
import {
  ADMIN,
  ADMIN_OTRA_EMPRESA,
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
  TRABAJADOR_OTRA_EMPRESA,
  crearRepositoriosEnMemoria,
  fechaDe,
  relojEn,
  desenvolver,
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
      expect(((await res.json()) as { codigo: string }).codigo, ruta).toBe('audiencia_no_permitida');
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
      // El portal muestra su aviso con este código (frontend/test/avisoAudiencia.test.ts).
      expect(((await res.json()) as { codigo: string }).codigo, ruta).toBe('audiencia_no_permitida');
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
    expect(
      (await m.request(`/api/sst/progreso`, json({ cursoId: CURSO_VISITANTES.id, posicion: 1, delta: 1 }, trabajador.cookie))).status,
    ).toBe(404);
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

  it('la lista del panel incluye al contratista, medido con el programa de su audiencia (0025)', async () => {
    const m = montar();
    await m.request('/api/admin/login/solicitar', json({ email: ADMIN.email }));
    const cookie = m.cookieDe(await m.request('/api/admin/login/verificar', json({ email: ADMIN.email, codigo: CODIGO_OTP_VALIDO })));
    const lista = (await (await m.request('/api/admin/trabajadores', get(cookie))).json()) as ListaTrabajadores;
    const fila = lista.filas.find((f) => f.id === CONTRATISTA.id);
    expect(fila).toMatchObject({ tipo: 'Contratista', actividadesTotal: actividadesEnOrden(PROGRAMA_CONTRATISTAS).length });
  });
});

describe('importación CSV con contratistas', () => {
  it('acepta tipo, empresa_contratista y nit; valida que vayan juntos; en un Trabajador se ignoran', () => {
    const csv = [
      'cedula;nombre;cargo;tipo;empresa_contratista;nit',
      '7000000001;Ana Ruiz;Soldadora;Contratista;Perforaciones del Sur SAS;900.555.111-2',
      '7000000002;Beto Gil;Ayudante;contratista;Perforaciones del Sur SAS;900555111-2 ',
      '7000000003;Carla Paz;Auxiliar;Trabajador;Perforaciones del Sur SAS;900.555.111-2',
      '7000000004;Dora Luz;Técnica;Contratista;Sin NIT SAS;',
      '7000000005;Eva Mar;Técnica;Contratista;Mal NIT;ABC',
      '7000000006;Fito Paez;Técnico;Contratista;;',
    ].join('\n');
    const { validas, errores } = desenvolver(prepararImportacion(csv));
    expect(validas.map((v) => [v.cedula, v.tipo, v.empresaContratista?.nit ?? null])).toEqual([
      ['7000000001', 'Contratista', '900.555.111-2'],
      ['7000000002', 'Contratista', '900555111-2'],
      ['7000000003', 'Trabajador', null],
      ['7000000006', 'Contratista', null],
    ]);
    expect(errores.map((e) => e.cedula)).toEqual(['7000000004', '7000000005']);
  });

  it('una columna genérica "Empresa" / "NIT empresa" (la propia, en nóminas) no rompe la importación', () => {
    const csv = [
      'Cédula;Nombre;Cargo;Tipo;Empresa;NIT empresa',
      '7000000021;Ana Ruiz;Soldadora;Trabajador;Volador Colombia SAS;900.111.222-3',
      '7000000022;Beto Gil;Ayudante;Trabajador;Volador Colombia SAS;900.111.222-3',
      '7000000023;Carla Paz;Auxiliar;Contratista;Volador Colombia SAS;900.111.222-3',
    ].join('\n');
    const { validas, errores } = desenvolver(prepararImportacion(csv));
    expect(errores).toEqual([]);
    // Sin alias: "Empresa" no se toma como empresa contratista, ni siquiera en el contratista.
    expect(validas.map((v) => [v.cedula, v.empresaContratista ?? null])).toEqual([
      ['7000000021', null],
      ['7000000022', null],
      ['7000000023', null],
    ]);
  });
});

describe('reclasificar Contratista → Trabajador (CHECK de 0012)', () => {
  it('PATCH: el tipo Trabajador pone empresa_contratista_id en NULL; otros cambios no la tocan', () => {
    expect(aColumnasTrabajador({ tipo: 'Trabajador' })).toEqual({ tipo: 'Trabajador', empresa_contratista_id: null });
    expect(aColumnasTrabajador({ tipo: 'Contratista' })).toEqual({ tipo: 'Contratista' });
    expect(aColumnasTrabajador({ nombre: 'Ana' })).not.toHaveProperty('empresa_contratista_id');
  });

  it('importación: la fila Trabajador lleva empresa_contratista_id NULL; la del contratista conserva la suya', () => {
    const base = { cedula: '7000000031', nombre: 'Ana', cargo: 'Soldadora' } as const;
    expect(filaUpsertTrabajador('e', { ...base, tipo: 'Trabajador' })).toMatchObject({ tipo: 'Trabajador', empresa_contratista_id: null });
    expect(filaUpsertTrabajador('e', { ...base, tipo: 'Contratista', empresaContratistaId: 'ec-1' })).toMatchObject({
      empresa_contratista_id: 'ec-1',
    });
    expect(filaUpsertTrabajador('e', { ...base, tipo: 'Contratista' })).not.toHaveProperty('empresa_contratista_id');
  });

  it('API: el contratista asociado vuelve a Trabajador por PATCH y por CSV sin error', async () => {
    const m = montar();
    await m.request('/api/admin/login/solicitar', json({ email: ADMIN.email }));
    const cookie = m.cookieDe(await m.request('/api/admin/login/verificar', json({ email: ADMIN.email, codigo: CODIGO_OTP_VALIDO })));
    const csv = (tipo: string) =>
      `cedula,nombre,cargo,tipo,empresa_contratista,nit\n7000000041,Ana Ruiz,Soldadora,${tipo},Perforaciones del Sur SAS,900.555.111-2\n`;
    expect((await m.request('/api/admin/trabajadores/importar', json({ csv: csv('Contratista') }, cookie))).status).toBe(200);
    const id = m.memoria.trabajadores.find((t) => t.cedula === '7000000041')?.id ?? '';
    expect(m.memoria.empresaContratistaDe.get(id)).toBeTruthy();
    expect(await (await m.request('/api/admin/trabajadores/importar', json({ csv: csv('Trabajador') }, cookie))).json()).toMatchObject({
      errores: [],
    });
    expect(m.memoria.trabajadores.find((t) => t.id === id)?.tipo).toBe('Trabajador');
    expect(m.memoria.empresaContratistaDe.has(id)).toBe(false);
    // Y por PATCH: se vuelve a asociar con el CSV y se reclasifica desde el panel.
    await m.request('/api/admin/trabajadores/importar', json({ csv: csv('Contratista') }, cookie));
    expect(m.memoria.empresaContratistaDe.has(id)).toBe(true);
    const patch = await m.request(`/api/admin/trabajadores/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ tipo: 'Trabajador' }),
    });
    expect(patch.status).toBe(200);
    expect(m.memoria.empresaContratistaDe.has(id)).toBe(false);
  });

  it('crea la empresa contratista una vez por NIT y la asocia al contratista', async () => {
    const m = montar();
    await m.request('/api/admin/login/solicitar', json({ email: ADMIN.email }));
    const cookie = m.cookieDe(await m.request('/api/admin/login/verificar', json({ email: ADMIN.email, codigo: CODIGO_OTP_VALIDO })));
    const csv =
      'cedula,nombre,cargo,tipo,empresa_contratista,nit\n7000000011,Ana Ruiz,Soldadora,Contratista,Perforaciones del Sur SAS,900.555.111-2\n7000000012,Beto Gil,Ayudante,Contratista,Perforaciones Sur,900.555.111-2\n';
    const res = await m.request('/api/admin/trabajadores/importar', json({ csv }, cookie));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ creados: 2, errores: [] });
    expect(m.memoria.empresasContratistas).toHaveLength(1);
    expect(m.memoria.empresasContratistas[0]).toMatchObject({ nombre: 'Perforaciones del Sur SAS', nit: '900.555.111-2' });
    const ana = m.memoria.trabajadores.find((t) => t.cedula === '7000000011');
    expect(ana).toMatchObject({ tipo: 'Contratista', empresaContratistaId: m.memoria.empresasContratistas[0]?.id });
  });
});

describe('reclasificar a Contratista exige el programa de contratistas', () => {
  async function adminDe(m: ReturnType<typeof montar>, email: string) {
    await m.request('/api/admin/login/solicitar', json({ email }));
    return m.cookieDe(await m.request('/api/admin/login/verificar', json({ email, codigo: CODIGO_OTP_VALIDO })));
  }
  const patch = (cookie: string, body: unknown) => ({
    method: 'PATCH',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify(body),
  });

  it('sin programa publicado: PATCH y alta como Contratista → 409 con mensaje claro; nada cambia', async () => {
    const m = montar();
    const cookie = await adminDe(m, ADMIN_OTRA_EMPRESA.email);
    const res = await m.request(`/api/admin/trabajadores/${TRABAJADOR_OTRA_EMPRESA.id}`, patch(cookie, { tipo: 'Contratista' }));
    expect(res.status).toBe(409);
    const error = (await res.json()) as { codigo: string; mensaje: string };
    expect(error.codigo).toBe('sin_programa_contratistas');
    expect(error.mensaje).toContain('programa de ingreso de contratistas');
    expect(m.memoria.trabajadores.find((t) => t.id === TRABAJADOR_OTRA_EMPRESA.id)?.tipo).toBe('Trabajador');

    const alta = await m.request(
      '/api/admin/trabajadores',
      json({ cedula: '7100000001', nombre: 'Ana Ruiz', cargo: 'Soldadora', tipo: 'Contratista', fechaExpedicion: '2010-01-01' }, cookie),
    );
    expect(alta.status).toBe(409);
    expect(m.memoria.trabajadores.some((t) => t.cedula === '7100000001')).toBe(false);
    // Otros cambios (y seguir como Trabajador) sí se permiten.
    expect((await m.request(`/api/admin/trabajadores/${TRABAJADOR_OTRA_EMPRESA.id}`, patch(cookie, { cargo: 'Supervisor' }))).status).toBe(
      200,
    );
  });

  it('sin programa publicado: la importación deja fuera las filas Contratista (error por fila) e importa el resto', async () => {
    const m = montar();
    const cookie = await adminDe(m, ADMIN_OTRA_EMPRESA.email);
    const csv = 'cedula;nombre;cargo;tipo\n7100000011;Ana Ruiz;Soldadora;Trabajador\n7100000012;Beto Gil;Ayudante;Contratista\n';
    const res = await m.request('/api/admin/trabajadores/importar', json({ csv }, cookie));
    expect(res.status).toBe(200);
    const resultado = (await res.json()) as { creados: number; errores: { fila: number; cedula: string; mensaje: string }[] };
    expect(resultado.creados).toBe(1);
    expect(resultado.errores).toEqual([
      { fila: 3, cedula: '7100000012', mensaje: expect.stringContaining('programa de ingreso de contratistas') },
    ]);
    expect(m.memoria.trabajadores.some((t) => t.cedula === '7100000012')).toBe(false);
  });

  it('con programa publicado: la reclasificación funciona', async () => {
    const m = montar();
    const cookie = await adminDe(m, ADMIN.email);
    const res = await m.request(`/api/admin/trabajadores/${TRABAJADOR.id}`, patch(cookie, { tipo: 'Contratista' }));
    expect(res.status).toBe(200);
    expect(m.memoria.trabajadores.find((t) => t.id === TRABAJADOR.id)?.tipo).toBe('Contratista');
  });
});
