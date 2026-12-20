import type { IntentoActivo, ResultadoIntento } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { createServices } from '../src/aplicacion/index.ts';
import {
  CEDULA,
  CEDULA_CONTRATISTA,
  CODIGO,
  CONFIG_PRUEBAS,
  CONTRATISTA,
  CURSO_093,
  CURSO_INDUCCION,
  CURSO_POLITICAS,
  CURSO_VISITANTES,
  PREGUNTAS_093,
  PROGRAMA_INDUCCION,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  fechaDe,
  relojEn,
  respuesta093,
  uuid,
} from './fakes.ts';

/**
 * Preguntas por grupos en TODAS las rutas de evaluación (el mismo `recorridoRoutes` montado en `/api/sst`,
 * `/api/contratistas` y `/api/induccion`): dos opciones del mismo grupo → 400 sin gastar el intento; una de cada
 * grupo → acierta. Origen: en QA se aceptaron dos obligaciones del trabajador (una en cada grupo) y se calificó
 * «Falló», porque el servidor solo contaba cuántas había por grupo.
 */

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };
const COMO_093 = { preguntasPorIntento: 12, notaMinima: 10, ordenFijo: true };
const P11 = PREGUNTAS_093[10]?.id ?? '';

const json = (body: unknown, cookie: string) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', cookie },
  body: JSON.stringify(body),
});

function montar() {
  const reloj = relojEn('2026-12-20T15:00:00.000Z');
  const cursos = [CURSO_093, CURSO_POLITICAS, { ...CURSO_VISITANTES, ...COMO_093 }, { ...CURSO_INDUCCION, ...COMO_093 }];
  const memoria = crearRepositoriosEnMemoria(reloj.ahora, cursos, PREGUNTAS_093, undefined, undefined, PROGRAMA_INDUCCION);
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  const app = createApp(() => services);
  const request = (path: string, init?: RequestInit) => app.request(path, init, ENV);
  async function login(cedula: string) {
    const res = await request('/api/sst/login', json({ cedula, fechaExpedicion: fechaDe(cedula), codigoEmpresa: CODIGO }, ''));
    return (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  }
  return { memoria, request, login };
}

const RUTAS = [
  { nombre: 'módulo de trabajadores', base: '/api/sst', cedula: CEDULA, personaId: TRABAJADOR.id, cursoId: CURSO_093.id },
  {
    nombre: 'contratistas',
    base: '/api/contratistas',
    cedula: CEDULA_CONTRATISTA,
    personaId: CONTRATISTA.id,
    cursoId: CURSO_VISITANTES.id,
  },
  { nombre: 'inducción general', base: '/api/induccion', cedula: CEDULA, personaId: TRABAJADOR.id, cursoId: CURSO_INDUCCION.id },
] as const;

/** Respuestas del intento con la pregunta por grupos respondida con `grupos`. */
function respuestas(intento: IntentoActivo, grupos: Record<string, string[]>) {
  return {
    intentoId: intento.intentoId,
    respuestas: intento.preguntas.map((p) => (p.id === P11 ? { preguntaId: p.id, grupos } : respuesta093(p, true))),
  };
}

describe.each(RUTAS)('grupos en $nombre ($base)', ({ base, cedula, personaId, cursoId }) => {
  async function abrir() {
    const m = montar();
    const cookie = await m.login(cedula);
    await m.memoria.completarVideo(personaId, cursoId);
    const abrirIntento = async () => {
      const res = await m.request(`${base}/cursos/${cursoId}/intentos`, json({}, cookie));
      expect(res.status).toBe(200);
      return (await res.json()) as IntentoActivo;
    };
    const enviar = (intento: IntentoActivo, grupos: Record<string, string[]>) =>
      m.request(`${base}/intentos/${intento.intentoId}/respuestas`, json(respuestas(intento, grupos), cookie));
    return { abrirIntento, enviar };
  }

  it('la pregunta llega con cada opción en su grupo', async () => {
    const { abrirIntento } = await abrir();
    const pregunta = (await abrirIntento()).preguntas.find((p) => p.id === P11);
    expect(pregunta?.opciones.map((o) => o.grupo).sort()).toEqual(['empleador', 'empleador', 'trabajador', 'trabajador']);
  });

  it('dos opciones del mismo grupo → 400 y el intento sigue abierto (no se gasta)', async () => {
    const { abrirIntento, enviar } = await abrir();
    const intento = await abrirIntento();
    const res = await enviar(intento, { trabajador: [uuid(111, 1)], empleador: [uuid(111, 2)] });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ codigo: 'respuestas_invalidas' });
    const otraVez = await abrirIntento();
    expect(otraVez).toMatchObject({ intentoId: intento.intentoId, intentoNumero: 1 });
  });

  it('una de cada grupo acierta y aprueba con las 10 calificables', async () => {
    const { abrirIntento, enviar } = await abrir();
    const res = await enviar(await abrirIntento(), { trabajador: [uuid(111, 2)], empleador: [uuid(111, 3)] });
    expect(res.status).toBe(200);
    expect((await res.json()) as ResultadoIntento).toMatchObject({ aprobado: true, puntaje: 10, total: 10, pendientesRevision: 2 });
  });
});
