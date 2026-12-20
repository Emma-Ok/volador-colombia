import type { RespuestasPersona } from '@volador/shared';
import { RespuestasPersona as RespuestasPersonaSchema } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { createServices } from '../src/aplicacion/index.ts';
import { armarRespuestasPersona, numerosDeIntento } from '../src/dominio/respuestasEvaluacion.ts';
import type { IntentoGuardado } from '../src/puertos/respuestasEvaluacion.ts';
import {
  ADMIN,
  CODIGO_OTP_VALIDO,
  CONFIG_PRUEBAS,
  CONTRATISTA,
  CURSO,
  EMPRESA,
  PREGUNTAS,
  TRABAJADOR,
  TRABAJADOR_OTRA_EMPRESA,
  crearRepositoriosEnMemoria,
  relojEn,
  uuid,
  versionUnoDe,
} from './fakes.ts';

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };
const CONSULTA = { id: '66666666-6666-4666-8666-000000000003', empresaId: EMPRESA.id, email: 'consulta@volador.test', nombre: 'Consulta' };
const ruta = (id: string) => `/api/admin/personas/${id}/evaluaciones/respuestas`;

async function montar() {
  const reloj = relojEn('2026-12-05T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  memoria.admins.push({ ...CONSULTA, rol: 'consulta' });
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  const app = createApp(() => services);
  const pedir = (method: string, path: string, cookie = '', body?: unknown) =>
    app.request(
      path,
      {
        method,
        headers: { cookie, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
      ENV,
    );
  const ingresarAdmin = async (email: string) => {
    await pedir('POST', '/api/admin/login/solicitar', '', { email });
    const res = await pedir('POST', '/api/admin/login/verificar', '', { email, codigo: CODIGO_OTP_VALIDO });
    return (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  };
  const sst = await ingresarAdmin(ADMIN.email);
  const consulta = await ingresarAdmin(CONSULTA.email);
  const vistas = () => memoria.auditoria.filter((a) => a.accion === 'ver_respuestas_evaluacion');
  return { memoria, pedir, sst, consulta, vistas };
}

type Montaje = Awaited<ReturnType<typeof montar>>;

/** Intento cerrado de 3 preguntas: acierta la 1 y la 2, falla la 3. Sin `conRespuestas`, como uno anterior al registro. */
function agregarIntento(m: Montaje, n: number, momento: string, opciones: { conRespuestas?: boolean; trabajadorId?: string } = {}) {
  const id = uuid(9800 + n);
  const preguntasIds = PREGUNTAS.slice(0, 3).map((p) => p.id);
  m.memoria.intentos.push({
    id,
    trabajadorId: opciones.trabajadorId ?? TRABAJADOR.id,
    cursoId: CURSO.id,
    versionId: versionUnoDe(CURSO.id),
    preguntasIds,
    iniciadoAt: momento,
    finalizadoAt: momento,
    puntaje: 2,
    total: 3,
    aprobado: false,
    archivado: false,
  });
  if (opciones.conRespuestas === false) return id;
  m.memoria.respuestas.push(
    ...preguntasIds.map((preguntaId, i) => {
      const elegida = i < 2 ? `${preguntaId.slice(0, -1)}1` : `${preguntaId.slice(0, -1)}3`;
      return { intentoId: id, preguntaId, opcionIds: [elegida], grupos: null, texto: null, correcta: i < 2 };
    }),
  );
  return id;
}

describe('GET /api/admin/personas/:id/evaluaciones/respuestas', () => {
  it('sst → 200 con el detalle por pregunta (más reciente primero) y una fila en audit_log sin las respuestas', async () => {
    const m = await montar();
    const primero = agregarIntento(m, 1, '2026-12-01T10:00:00.000Z');
    const segundo = agregarIntento(m, 2, '2026-12-02T10:00:00.000Z');

    const res = await m.pedir('GET', ruta(TRABAJADOR.id), m.sst);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const cuerpo = RespuestasPersonaSchema.parse(await res.json());
    expect(cuerpo.personaId).toBe(TRABAJADOR.id);
    expect(cuerpo.intentos.map((i) => [i.intentoId, i.numeroIntento])).toEqual([
      [segundo, 2],
      [primero, 1],
    ]);
    const [intento] = cuerpo.intentos;
    expect(intento).toMatchObject({ moduloId: CURSO.id, moduloTitulo: CURSO.titulo, versionEvaluacion: 1, puntaje: 2, total: 3 });
    expect(intento?.conDetalle).toBe(true);
    expect(intento?.respuestas.map((r) => [r.orden, r.enunciado, r.acerto])).toEqual([
      [1, 'Pregunta 1', true],
      [2, 'Pregunta 2', true],
      [3, 'Pregunta 3', false],
    ]);
    const tercera = intento?.respuestas[2];
    expect(tercera?.opcionElegidaId).toBe(uuid(3, 3));
    expect(tercera?.opciones.find((o) => o.correcta)?.id).toBe(uuid(3, 1));

    expect(m.vistas()).toHaveLength(1);
    const [fila] = m.vistas();
    expect(fila).toMatchObject({ adminId: ADMIN.id, entidad: 'persona', entidadId: TRABAJADOR.id });
    expect(fila?.detalle).toEqual({ antes: null, despues: '{"intentos":2}' });
    expect(JSON.stringify(fila)).not.toContain('Pregunta');
  });

  it('consulta → 403 y no queda fila en audit_log', async () => {
    const m = await montar();
    agregarIntento(m, 1, '2026-12-01T10:00:00.000Z');
    const res = await m.pedir('GET', ruta(TRABAJADOR.id), m.consulta);
    expect(res.status).toBe(403);
    expect(((await res.json()) as { codigo: string }).codigo).toBe('solo_responsable_sst');
    expect(m.vistas()).toHaveLength(0);
  });

  it('id inválido → 400; persona inexistente o de otra empresa → 404 (sin auditar)', async () => {
    const m = await montar();
    const invalido = await m.pedir('GET', ruta('no-es-un-uuid'), m.sst);
    expect(invalido.status).toBe(400);
    expect(((await invalido.json()) as { codigo: string }).codigo).toBe('id_invalido');
    expect((await m.pedir('GET', ruta(uuid(424242)), m.sst)).status).toBe(404);
    expect((await m.pedir('GET', ruta(TRABAJADOR_OTRA_EMPRESA.id), m.sst)).status).toBe(404);
    expect(m.vistas()).toHaveLength(0);
  });

  it('sin sesión del panel → 401', async () => {
    const m = await montar();
    expect((await m.pedir('GET', ruta(TRABAJADOR.id))).status).toBe(401);
  });

  it('un intento sin respuestas guardadas sale con conDetalle false', async () => {
    const m = await montar();
    agregarIntento(m, 1, '2026-12-01T10:00:00.000Z', { conRespuestas: false });
    const cuerpo = (await (await m.pedir('GET', ruta(TRABAJADOR.id), m.sst)).json()) as RespuestasPersona;
    expect(cuerpo.intentos[0]).toMatchObject({ conDetalle: false, respuestas: [] });
  });

  it('una evaluación republicada después del intento sigue mostrando el enunciado que respondió', async () => {
    const m = await montar();
    agregarIntento(m, 1, '2026-12-01T10:00:00.000Z');
    const borrador = await m.memoria.repos.contenido.borradorEvaluacion(CURSO.id, ADMIN.id);
    m.memoria.preguntasDe.set(
      borrador,
      (m.memoria.preguntasDe.get(borrador) ?? []).map((p) => ({ ...p, enunciado: `${p.enunciado} (v2)` })),
    );
    expect(await m.memoria.repos.contenido.publicarEvaluacion(borrador, ADMIN.id)).toBe(true);

    const cuerpo = (await (await m.pedir('GET', ruta(TRABAJADOR.id), m.sst)).json()) as RespuestasPersona;
    const enunciados = cuerpo.intentos[0]?.respuestas.map((r) => r.enunciado) ?? [];
    expect(enunciados).toEqual(['Pregunta 1', 'Pregunta 2', 'Pregunta 3']);
    expect(cuerpo.intentos[0]?.versionEvaluacion).toBe(1);
  });

  it('una persona retirada o un contratista se ven igual (es historial)', async () => {
    const m = await montar();
    agregarIntento(m, 1, '2026-12-01T10:00:00.000Z', { trabajadorId: CONTRATISTA.id });
    expect((await m.pedir('POST', `/api/admin/trabajadores/${CONTRATISTA.id}/retirar`, m.sst, { motivo: 'Fin' })).status).toBe(200);
    const res = await m.pedir('GET', ruta(CONTRATISTA.id), m.sst);
    expect(res.status).toBe(200);
    expect(((await res.json()) as RespuestasPersona).intentos).toHaveLength(1);
  });

  it('sin intentos → lista vacía, y la consulta igual queda auditada', async () => {
    const m = await montar();
    const cuerpo = (await (await m.pedir('GET', ruta(TRABAJADOR.id), m.sst)).json()) as RespuestasPersona;
    expect(cuerpo.intentos).toEqual([]);
    expect(m.vistas()[0]?.detalle).toEqual({ antes: null, despues: '{"intentos":0}' });
  });
});

describe('armarRespuestasPersona (puro)', () => {
  const intento = (id: string, cursoId: string, iniciadoAt: string): IntentoGuardado => ({
    id,
    cursoId,
    cursoTitulo: 'M',
    versionEvaluacion: 1,
    modoNota: 'puntaje',
    preguntasIds: ['p1'],
    iniciadoAt,
    finalizadoAt: iniciadoAt,
    puntaje: 1,
    total: 1,
    aprobado: true,
    archivado: false,
  });

  it('numera por módulo según la fecha de inicio', () => {
    const numeros = numerosDeIntento([
      intento('b', 'm1', '2026-12-02T00:00:00Z'),
      intento('a', 'm1', '2026-12-01T00:00:00Z'),
      intento('c', 'm2', '2026-12-03T00:00:00Z'),
    ]);
    expect([numeros.get('a'), numeros.get('b'), numeros.get('c')]).toEqual([1, 2, 1]);
  });

  it('fila anterior a 0009 (solo opcion_id, sin resultado): deduce el acierto de una opción única', () => {
    const r = armarRespuestasPersona('t', {
      intentos: [intento('a', 'm1', '2026-12-01T00:00:00Z')],
      respuestas: [{ intentoId: 'a', preguntaId: 'p1', opcionId: 'o1', opcionIds: [], texto: null, grupos: null, correcta: null }],
      preguntas: [
        {
          id: 'p1',
          tipo: 'unica',
          enunciado: '¿?',
          califica: true,
          puntos: 1,
          grupos: null,
          opciones: [
            { id: 'o1', texto: 'Sí', esCorrecta: true, grupo: null },
            { id: 'o2', texto: 'No', esCorrecta: false, grupo: null },
          ],
        },
      ],
    });
    expect(r.intentos[0]?.respuestas[0]).toMatchObject({ opcionElegidaId: 'o1', opcionesElegidasIds: ['o1'], acerto: true });
  });

  it('pregunta abierta: texto y sin calificar (acerto null)', () => {
    const r = armarRespuestasPersona('t', {
      intentos: [intento('a', 'm1', '2026-12-01T00:00:00Z')],
      respuestas: [{ intentoId: 'a', preguntaId: 'p1', opcionId: null, opcionIds: [], texto: 'En 2010', grupos: null, correcta: null }],
      preguntas: [{ id: 'p1', tipo: 'abierta', enunciado: '¿Año?', califica: false, puntos: 1, grupos: null, opciones: [] }],
    });
    expect(r.intentos[0]?.respuestas[0]).toMatchObject({ texto: 'En 2010', acerto: null, opcionElegidaId: null });
  });

  const preguntaSimple = (id: string, califica = true) => ({
    id,
    tipo: califica ? ('unica' as const) : ('abierta' as const),
    enunciado: id,
    califica,
    puntos: 1,
    grupos: null,
    opciones: [],
  });
  const tres = { ...intento('a', 'm1', '2026-12-01T00:00:00Z'), preguntasIds: ['p1', 'p2', 'p3'], puntaje: 2, aprobado: false };

  it('intento nuevo (total sin las que no califican): 2 de 2, 1 para revisar', () => {
    const r = armarRespuestasPersona('t', {
      intentos: [{ ...tres, total: 2 }],
      respuestas: [],
      preguntas: [preguntaSimple('p1'), preguntaSimple('p2'), preguntaSimple('p3', false)],
    });
    expect(r.intentos[0]).toMatchObject({ puntaje: 2, total: 2, paraRevisar: 1 });
  });

  it('intento viejo (su total incluye las que no califican): se muestra como se guardó, sin «para revisar»', () => {
    const r = armarRespuestasPersona('t', {
      intentos: [{ ...tres, total: 3 }],
      respuestas: [],
      preguntas: [preguntaSimple('p1'), preguntaSimple('p2'), preguntaSimple('p3', false)],
    });
    expect(r.intentos[0]).toMatchObject({ puntaje: 2, total: 3, paraRevisar: null });
  });

  it('sin preguntas que no califiquen: paraRevisar null', () => {
    const r = armarRespuestasPersona('t', {
      intentos: [{ ...tres, total: 3 }],
      respuestas: [],
      preguntas: [preguntaSimple('p1'), preguntaSimple('p2'), preguntaSimple('p3')],
    });
    expect(r.intentos[0]?.paraRevisar).toBeNull();
  });

  it('grupos: cada opción con el título de su grupo y dónde la puso la persona («Grupo N» sin título)', () => {
    const r = armarRespuestasPersona('t', {
      intentos: [intento('a', 'm1', '2026-12-01T00:00:00Z')],
      respuestas: [
        {
          intentoId: 'a',
          preguntaId: 'p1',
          opcionId: null,
          opcionIds: ['t1', 't2'],
          texto: null,
          grupos: { trab: ['t1'], emp: ['t2'] },
          correcta: false,
        },
      ],
      preguntas: [
        {
          id: 'p1',
          tipo: 'grupos',
          enunciado: 'Una obligación de cada uno',
          califica: true,
          puntos: 1,
          grupos: [
            { id: 'trab', titulo: 'Obligación del trabajador' },
            { id: 'emp', titulo: '' },
          ],
          opciones: [
            { id: 't1', texto: 'Usar EPP', esCorrecta: true, grupo: 'trab' },
            { id: 't2', texto: 'Cumplir normas', esCorrecta: true, grupo: 'trab' },
            { id: 'e1', texto: 'Capacitar', esCorrecta: true, grupo: 'emp' },
          ],
        },
      ],
    });
    const respuesta = r.intentos[0]?.respuestas[0];
    expect(respuesta?.opciones.map((o) => o.grupo)).toEqual(['Obligación del trabajador', 'Obligación del trabajador', 'Grupo 2']);
    expect(respuesta?.elegidasEnGrupo).toEqual({ t1: 'Obligación del trabajador', t2: 'Grupo 2' });
    expect(respuesta?.acerto).toBe(false);
  });
});
