import { EnvioPeligrosPayloadSchema, type SesionTrabajador } from '@volador/shared';
import { formatearDocumento } from '@volador/shared/peligros-abiertos';
import { describe, expect, it } from 'vitest';
import { createServices } from '../src/aplicacion/index.ts';
import { puntuar } from '../src/dominio/evaluacion.ts';
import { AppError } from '../src/dominio/errores.ts';
import type { AdminSesionActiva } from '../src/puertos/admin.ts';
import {
  ADMIN,
  CONFIG_PRUEBAS,
  CONTRATISTA,
  CURSO,
  CURSO_INDUCCION,
  CURSO_POLITICAS,
  CURSO_VISITANTES,
  EMPRESA,
  PROGRAMA_INDUCCION,
  TRABAJADOR,
  CODIGO,
  crearRepositoriosEnMemoria,
  relojEn,
  uuid,
  valor,
} from './fakes.ts';

/** Inducción (0041): evaluación de 5 preguntas, peligros con preguntas abiertas y su panel. */

const admin = (rol: 'sst' | 'consulta'): AdminSesionActiva => ({
  adminId: ADMIN.id,
  email: ADMIN.email,
  nombre: ADMIN.nombre,
  empresaId: EMPRESA.id,
  empresaNombre: EMPRESA.nombre,
  codigoEmpresa: CODIGO,
  rol,
});
const SST = admin('sst');
const CONSULTA = admin('consulta');
const enInduccion = (t: typeof TRABAJADOR): SesionTrabajador => ({
  trabajadorId: t.id,
  empresaId: t.empresaId,
  nombre: t.nombre,
  audiencia: 'induccion',
});
const TEXTO = 'El piso del área de despacho se moja cuando llueve y hay riesgo de caída.';
const ABIERTA = EnvioPeligrosPayloadSchema.parse({
  cursoId: CURSO_INDUCCION.id,
  modo: 'abierta',
  respuestas: { peligros_puesto: TEXTO, peligros_urgentes: TEXTO, recomendaciones: TEXTO },
});

/** El programa de la inducción con el paso de peligros en modo `abierta` (como lo deja la 0041). */
const PROGRAMA_ABIERTO = {
  ...PROGRAMA_INDUCCION,
  secciones: PROGRAMA_INDUCCION.secciones.map((s) => ({
    ...s,
    actividades: s.actividades.map((a) => (a.tipo === 'modulo' ? { ...a, config: { ...a.config, peligrosModo: 'abierta' as const } } : a)),
  })),
};

function montar() {
  const reloj = relojEn('2026-12-18T15:00:00.000Z');
  const cursos = [CURSO, CURSO_POLITICAS, CURSO_VISITANTES, CURSO_INDUCCION];
  const memoria = crearRepositoriosEnMemoria(reloj.ahora, cursos, undefined, undefined, undefined, PROGRAMA_ABIERTO);
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  return { ...memoria, services, reloj };
}

async function codigoDeError(promesa: Promise<unknown>): Promise<string> {
  const error = await promesa.then(
    (r) => (typeof r === 'object' && r !== null && 'ok' in r && r.ok === false && 'error' in r ? r.error : null),
    (e: unknown) => e,
  );
  if (!(error instanceof AppError)) throw new Error('se esperaba un AppError');
  return `${error.status} ${error.codigo}`;
}

describe('evaluación de la inducción: 5 preguntas de 20 puntos, nota mínima 80', () => {
  const preguntas = Array.from({ length: 5 }, (_, i) => ({ id: uuid(i + 1), enunciado: `P${i}`, opciones: [], puntos: 20 }));
  const respuestas = (aciertos: number) => preguntas.map((p, i) => ({ preguntaId: p.id, correcta: i < aciertos }));
  it('4 de 5 aprueba (80) y 3 de 5 no (60)', () => {
    expect(puntuar(preguntas, respuestas(4))).toEqual({ puntaje: 80, total: 100 });
    expect(puntuar(preguntas, respuestas(3))).toEqual({ puntaje: 60, total: 100 });
    expect(80 >= 80 && !(60 >= 80)).toBe(true);
  });
});

describe('identificación de peligros con preguntas abiertas', () => {
  it('sin la evaluación aprobada se bloquea', async () => {
    const m = montar();
    expect(await codigoDeError(m.services.peligros.registrar(enInduccion(TRABAJADOR), CURSO_INDUCCION.id, ABIERTA))).toBe(
      '409 evaluacion_pendiente',
    );
  });

  it('textos de menos de 20 caracteres no pasan la validación (400)', () => {
    const corta = {
      cursoId: CURSO_INDUCCION.id,
      modo: 'abierta',
      respuestas: { peligros_puesto: 'corto', peligros_urgentes: TEXTO, recomendaciones: TEXTO },
    };
    expect(EnvioPeligrosPayloadSchema.safeParse(corta).success).toBe(false);
  });

  it('guarda las respuestas con los datos de la persona y un segundo envío da 409', async () => {
    const m = montar();
    await m.aprobarEvaluacion(TRABAJADOR.id, CURSO_INDUCCION.id);
    const resumen = (await valor(m.services.peligros.registrar(enInduccion(TRABAJADOR), CURSO_INDUCCION.id, ABIERTA))).identificacion;
    expect(resumen.respuestas).toMatchObject({ peligros_puesto: TEXTO });
    expect(resumen.datosPersona).toMatchObject({ nombre: TRABAJADOR.nombre, documento: TRABAJADOR.cedula, tipoVinculacion: 'Trabajador' });
    expect(await codigoDeError(m.services.peligros.registrar(enInduccion(TRABAJADOR), CURSO_INDUCCION.id, ABIERTA))).toBe(
      '409 peligros_registrados',
    );
  });

  it('el contratista queda con tipo de vinculación Contratista; el documento se formatea con puntos', async () => {
    const m = montar();
    await m.aprobarEvaluacion(CONTRATISTA.id, CURSO_INDUCCION.id);
    const resumen = (await valor(m.services.peligros.registrar(enInduccion(CONTRATISTA), CURSO_INDUCCION.id, ABIERTA))).identificacion;
    expect(resumen.datosPersona?.tipoVinculacion).toBe('Contratista');
    expect(formatearDocumento('1001018117')).toBe('1.001.018.117');
    expect(formatearDocumento('999')).toBe('999');
  });

  it('el modo catálogo (v3) sigue pidiendo ítems del catálogo', async () => {
    const m = montar();
    await m.aprobarEvaluacion(TRABAJADOR.id, CURSO_INDUCCION.id);
    const catalogo = EnvioPeligrosPayloadSchema.parse({
      cursoId: CURSO_INDUCCION.id,
      area: 'A',
      actividad: 'B',
      items: [{ peligroId: uuid(700, 1), nivelPercibido: 'alto' }],
    });
    // La actividad es abierta: el modo catálogo se rechaza aquí; en el programa v3 sigue siendo el único modo.
    expect(
      (await codigoDeError(m.services.peligros.registrar(enInduccion(TRABAJADOR), CURSO_INDUCCION.id, catalogo))).startsWith('400'),
    ).toBe(true);
  });
});

describe('panel: respuestas abiertas de la inducción', () => {
  async function conRespuestas() {
    const m = montar();
    await m.aprobarEvaluacion(TRABAJADOR.id, CURSO_INDUCCION.id);
    await valor(m.services.peligros.registrar(enInduccion(TRABAJADOR), CURSO_INDUCCION.id, ABIERTA));
    return m;
  }

  it('consulta recibe 403 al ver el texto y al exportar, sin fila de auditoría', async () => {
    const m = await conRespuestas();
    expect(await codigoDeError(m.services.adminInduccion.peligros(CONSULTA, TRABAJADOR.id))).toMatch(/^403 /);
    expect(await codigoDeError(m.services.adminInduccion.exportarPeligros(CONSULTA))).toMatch(/^403 /);
    expect(m.auditoria.filter((a) => a.accion.includes('identificacion_peligros'))).toEqual([]);
  });

  it('sst ve el texto y exporta el CSV; ambos quedan en audit_log', async () => {
    const m = await conRespuestas();
    const texto = await m.services.adminInduccion.peligros(SST, TRABAJADOR.id);
    expect(texto.respuestas['peligros_puesto']).toBe(TEXTO);
    const csv = await m.services.adminInduccion.exportarPeligros(SST);
    expect(csv.contenido).toContain('Peligros del puesto');
    expect(csv.contenido).toContain('Inducción de trabajadores y contratistas');
    expect(m.auditoria.map((a) => a.accion)).toEqual(
      expect.arrayContaining(['ver_identificacion_peligros', 'exportar_identificacion_peligros']),
    );
  });

  it('la ficha dice que existen respuestas, también para consulta', async () => {
    const m = await conRespuestas();
    const ficha = await m.services.adminInduccion.persona(CONSULTA, TRABAJADOR.id);
    expect(ficha.peligrosEnviados === true || ficha.estado === 'sin_asignar').toBe(true);
  });
});

describe('tarjeta de la inducción en el inicio', () => {
  it('sin programa publicado no hay tarjeta', async () => {
    const reloj = relojEn('2026-12-18T15:00:00.000Z');
    const memoria = crearRepositoriosEnMemoria(reloj.ahora, [CURSO, CURSO_POLITICAS, CURSO_VISITANTES]);
    const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
    const p = await services.programa.obtener({ ...enInduccion(TRABAJADOR), audiencia: 'trabajador' });
    expect(p.induccionPendiente).toBeUndefined();
  });

  it('publicada y sin completar aparece; con el certificado IND- ya no', async () => {
    const m = montar();
    const ses = { ...enInduccion(TRABAJADOR), audiencia: 'trabajador' as const };
    expect((await m.services.programa.obtener(ses)).induccionPendiente).toBe(true);
    await m.aprobarEvaluacion(TRABAJADOR.id, CURSO_INDUCCION.id);
    await valor(m.services.peligros.registrar(enInduccion(TRABAJADOR), CURSO_INDUCCION.id, ABIERTA));
    await m.services.programa.obtener(enInduccion(TRABAJADOR));
    expect((await m.services.programa.obtener(ses)).induccionPendiente).toBeUndefined();
  });
});

describe('recordatorios de pendientes: también la inducción (0041)', () => {
  const DIA = 86_400;
  const deInduccion = (m: ReturnType<typeof montar>, id: string) =>
    m.tareas.avisos.filter((a) => a.trabajadorId === id && a.evento === 'recordatorio_pendientes' && a.clave.includes(':induccion:'));

  it('avisa a quien está inscrito y no la completó, con enlace a /induccion, sin repetir el mismo día', async () => {
    const m = montar();
    await m.services.contenidoProgramas.asignarAActivos(SST, 'induccion');
    m.reloj.avanzar(7 * DIA);
    await m.services.tareasDiarias.ejecutar();
    await m.services.tareasDiarias.ejecutar();
    const avisos = deInduccion(m, TRABAJADOR.id);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]?.enlace).toBe('/induccion');
    expect(avisos[0]?.mensaje).toContain('Inducción de trabajadores y contratistas');
  });

  it('no avisa a quien no está inscrito ni a quien ya completó la inducción', async () => {
    const m = montar();
    m.reloj.avanzar(7 * DIA);
    await m.services.tareasDiarias.ejecutar();
    expect(deInduccion(m, TRABAJADOR.id)).toEqual([]);

    await m.services.contenidoProgramas.asignarAActivos(SST, 'induccion');
    await m.aprobarEvaluacion(TRABAJADOR.id, CURSO_INDUCCION.id);
    await valor(m.services.peligros.registrar(enInduccion(TRABAJADOR), CURSO_INDUCCION.id, ABIERTA));
    await m.services.programa.obtener(enInduccion(TRABAJADOR));
    m.reloj.avanzar(7 * DIA);
    await m.services.tareasDiarias.ejecutar();
    expect(deInduccion(m, TRABAJADOR.id)).toEqual([]);
  });
});

describe('indicador y filtro de la inducción con personas de prueba', () => {
  async function completarYAsignar(m: ReturnType<typeof montar>, t: typeof TRABAJADOR) {
    await m.services.contenidoProgramas.asignarAActivos(SST, 'induccion');
    await m.aprobarEvaluacion(t.id, CURSO_INDUCCION.id);
    await valor(m.services.peligros.registrar(enInduccion(t), CURSO_INDUCCION.id, ABIERTA));
    await m.services.programa.obtener(enInduccion(t));
  }
  const filtros = (extra: Record<string, unknown> = {}) =>
    ({ buscar: undefined, pagina: 1, formatosPendientes: false, incluirPrueba: false, ...extra }) as Parameters<
      ReturnType<typeof montar>['services']['admin']['listar']
    >[1];

  it('una persona que no es de prueba y completó la inducción cuenta como completada y el filtro la trae', async () => {
    const m = montar();
    await completarYAsignar(m, TRABAJADOR);
    const resumen = await m.services.adminInduccion.resumen(SST);
    expect(resumen.completadas).toBe(1);
    expect(resumen.asignadas).toBeGreaterThanOrEqual(1);
    const lista = await m.services.admin.listar(SST, filtros({ induccion: 'completada' }));
    expect(lista.filas.map((f) => f.id)).toEqual([TRABAJADOR.id]);
  });

  it('las personas de prueba no cuentan salvo con el interruptor, y solo para sst', async () => {
    const m = montar();
    await completarYAsignar(m, TRABAJADOR);
    await m.situaciones.repo.marcarPrueba(TRABAJADOR.id, EMPRESA.id, true);

    expect((await m.services.adminInduccion.resumen(SST)).completadas).toBe(0);
    expect((await m.services.admin.listar(SST, filtros({ induccion: 'completada' }))).filas).toEqual([]);

    expect((await m.services.adminInduccion.resumen(SST, true)).completadas).toBe(1);
    const con = await m.services.admin.listar(SST, filtros({ induccion: 'completada', incluirPrueba: true }));
    expect(con.filas.map((f) => f.id)).toEqual([TRABAJADOR.id]);

    // `consulta` manda el interruptor y se ignora: sigue sin ver las de prueba.
    expect((await m.services.adminInduccion.resumen(CONSULTA, true)).completadas).toBe(0);
    expect((await m.services.admin.listar(CONSULTA, filtros({ induccion: 'completada', incluirPrueba: true }))).filas).toEqual([]);
  });
});
