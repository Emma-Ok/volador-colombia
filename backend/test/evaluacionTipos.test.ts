import type { SesionTrabajador } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createServices } from '../src/aplicacion/index.ts';
import {
  aPreguntaPublica,
  calificarRespuestas,
  desempeno,
  esCorrecta,
  nota,
  preguntaValida,
  validarRespuesta,
} from '../src/dominio/evaluacion.ts';
import type { PreguntaConOpciones } from '../src/puertos/evaluacion.ts';
import {
  ADMIN,
  CONFIG_PRUEBAS,
  EMPRESA,
  CURSO_093,
  CURSO_POLITICAS,
  PREGUNTAS_093,
  PROGRAMA_MODULOS,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
  respuesta093,
  uuid,
} from './fakes.ts';

/** Evaluación real (SST-FOR-093, 0009): tipos de pregunta, orden fijo, umbral 10/12 y revisión del responsable. */

const SESION: SesionTrabajador = {
  trabajadorId: TRABAJADOR.id,
  empresaId: TRABAJADOR.empresaId,
  nombre: TRABAJADOR.nombre,
  audiencia: 'trabajador',
};
const P = (n: number): PreguntaConOpciones => {
  const p = PREGUNTAS_093[n - 1];
  if (!p) throw new Error(`falta la pregunta ${n}`);
  return p;
};
const sinAzar = () => 0;

describe('tipos de pregunta (lógica pura)', () => {
  it('todas las del formato son válidas; una única con dos correctas o un grupo inalcanzable no', () => {
    expect(PREGUNTAS_093.every(preguntaValida)).toBe(true);
    expect(preguntaValida({ ...P(2), opciones: P(2).opciones.map((o) => ({ ...o, esCorrecta: true })) })).toBe(false);
    expect(preguntaValida({ ...P(11), opciones: P(11).opciones.map((o) => ({ ...o, grupo: 'trabajador' })) })).toBe(false);
    expect(preguntaValida({ ...P(6), seleccionar: 10 })).toBe(false);
    // Una abierta no lleva opciones.
    expect(preguntaValida({ ...P(1), opciones: P(2).opciones })).toBe(false);
  });

  it('vista pública: sin la clave; en grupos, cada opción con su grupo; las fijas al final', () => {
    const publica = aPreguntaPublica(P(5), () => 0.99);
    expect(publica.opciones.at(-1)?.id).toBe(uuid(105, 6));
    expect(publica.opciones.every((o) => !('grupo' in o))).toBe(true);
    const grupos = aPreguntaPublica(P(11), sinAzar);
    expect(grupos.grupos?.map((g) => g.id)).toEqual(['trabajador', 'empleador']);
    expect(grupos.opciones.find((o) => o.id === uuid(111, 1))?.grupo).toBe('trabajador');
    expect(grupos.opciones.find((o) => o.id === uuid(111, 4))?.grupo).toBe('empleador');
    expect(JSON.stringify([publica, grupos])).not.toMatch(/correcta|esCorrecta/i);
    expect(aPreguntaPublica(P(1), sinAzar)).toMatchObject({ tipo: 'abierta', califica: false, opciones: [] });
  });

  it('unica: una opción de la pregunta; correcta solo la de la clave', () => {
    expect(validarRespuesta(P(9), { preguntaId: P(9).id, opcionIds: [uuid(109, 1), uuid(109, 2)] })).toBeNull();
    const buena = validarRespuesta(P(9), { preguntaId: P(9).id, opcionIds: [uuid(109, 1)] });
    const mala = validarRespuesta(P(9), { preguntaId: P(9).id, opcionIds: [uuid(109, 3)] });
    expect(buena && esCorrecta(P(9), buena)).toBe(true);
    expect(mala && esCorrecta(P(9), mala)).toBe(false);
  });

  it('multiple_n: exactamente N distintas; correcta si todas son válidas', () => {
    expect(validarRespuesta(P(6), { preguntaId: P(6).id, opcionIds: [uuid(106, 1), uuid(106, 2)] })).toBeNull();
    expect(validarRespuesta(P(6), { preguntaId: P(6).id, opcionIds: [uuid(106, 1), uuid(106, 1), uuid(106, 2)] })).toBeNull();
    const tres = validarRespuesta(P(6), { preguntaId: P(6).id, opcionIds: [uuid(106, 1), uuid(106, 5), uuid(106, 9)] });
    expect(tres && esCorrecta(P(6), tres)).toBe(true);
    const conInvalida: PreguntaConOpciones = {
      ...P(8),
      opciones: P(8).opciones.map((o, i) => ({ ...o, esCorrecta: i > 0 })),
    };
    const r = validarRespuesta(conInvalida, { preguntaId: P(8).id, opcionIds: [uuid(108, 1), uuid(108, 2)] });
    expect(r && esCorrecta(conInvalida, r)).toBe(false);
  });

  it('multiple_exacta: correcta solo con el conjunto exacto; sin calificar → null', () => {
    const exacta: PreguntaConOpciones = {
      ...P(7),
      califica: true,
      opciones: P(7).opciones.map((o, i) => ({ ...o, esCorrecta: i < 2 })),
    };
    const r = (ids: string[]) => validarRespuesta(exacta, { preguntaId: exacta.id, opcionIds: ids });
    const justo = r([uuid(107, 2), uuid(107, 1)]);
    const deMas = r([uuid(107, 1), uuid(107, 2), uuid(107, 3)]);
    const deMenos = r([uuid(107, 1)]);
    expect(justo && esCorrecta(exacta, justo)).toBe(true);
    expect(deMas && esCorrecta(exacta, deMas)).toBe(false);
    expect(deMenos && esCorrecta(exacta, deMenos)).toBe(false);
    expect(r([])).toBeNull();
    const epp = validarRespuesta(P(7), { preguntaId: P(7).id, opcionIds: [uuid(107, 1)] });
    expect(epp && esCorrecta(P(7), epp)).toBeNull();
  });

  it('grupos: una por grupo, cada una del suyo y sin repetir; 1 y 1 acierta', () => {
    const v = (grupos: Record<string, string[]>) => validarRespuesta(P(11), { preguntaId: P(11).id, grupos });
    const bien = v({ trabajador: [uuid(111, 2)], empleador: [uuid(111, 4)] });
    expect(bien && esCorrecta(P(11), bien)).toBe(true);
    // Opciones en el grupo ajeno, o las dos del mismo grupo: no encaja (la ruta responde 400).
    expect(v({ trabajador: [uuid(111, 4)], empleador: [uuid(111, 1)] })).toBeNull();
    expect(v({ trabajador: [uuid(111, 1)], empleador: [uuid(111, 2)] })).toBeNull();
    expect(v({ trabajador: [uuid(111, 1)] })).toBeNull();
    expect(v({ trabajador: [uuid(111, 1)], empleador: [uuid(111, 1)] })).toBeNull();
    expect(v({ trabajador: [uuid(111, 1)], otro: [uuid(111, 3)] })).toBeNull();
    expect(v({ trabajador: [uuid(111, 1), uuid(111, 2)], empleador: [uuid(111, 3)] })).toBeNull();
  });

  it('abierta: exige texto, se guarda y no se califica', () => {
    expect(validarRespuesta(P(1), { preguntaId: P(1).id, texto: '   ' })).toBeNull();
    expect(validarRespuesta(P(1), { preguntaId: P(1).id, opcionIds: [uuid(1, 1)], texto: 'x' })).toBeNull();
    const r = validarRespuesta(P(1), { preguntaId: P(1).id, texto: '  2012, exploración  ' });
    expect(r).toMatchObject({ texto: '2012, exploración', opcionIds: [] });
    expect(r && calificarRespuestas(PREGUNTAS_093, [r])[0]?.correcta).toBeNull();
  });

  it('escala del formato: nota sobre 10 y desempeño', () => {
    expect(nota(10, 12)).toBe(8.3);
    expect(nota(12, 12)).toBe(10);
    expect(nota(7, 12)).toBe(5.8);
    expect([7, 8, 9, 10, 12].map((n) => desempeno(n, 12))).toEqual(['insatisfactorio', 'bueno', 'bueno', 'alto', 'alto']);
  });
});

describe('evaluación SST-FOR-093 (servicio)', () => {
  function montar() {
    const reloj = relojEn('2026-12-06T15:00:00.000Z');
    const memoria = crearRepositoriosEnMemoria(reloj.ahora, [CURSO_093, CURSO_POLITICAS], PREGUNTAS_093, PROGRAMA_MODULOS);
    const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
    return { ...memoria, services };
  }

  async function intentoAbierto() {
    const m = montar();
    await m.completarVideo(TRABAJADOR.id, CURSO_093.id);
    const intento = await m.services.evaluacion.iniciarIntento(SESION, CURSO_093.id);
    return { ...m, intento };
  }

  it('orden fijo: las 12 preguntas en el orden del formato', async () => {
    const { intento } = await intentoAbierto();
    expect(intento.preguntas.map((p) => p.id)).toEqual(PREGUNTAS_093.map((p) => p.id));
    expect(JSON.stringify(intento)).not.toMatch(/esCorrecta|es_correcta/i);
  });

  /** Responde el intento con las únicas de `malas` (números del formato) equivocadas. */
  async function responder(malas: readonly number[]) {
    const m = await intentoAbierto();
    const resultado = await m.services.evaluacion.enviarRespuestas(SESION, m.intento.intentoId, {
      intentoId: m.intento.intentoId,
      respuestas: m.intento.preguntas.map((p) => respuesta093(p, !malas.some((n) => P(n).id === p.id))),
    });
    return { ...m, resultado };
  }

  it('las 2 que no se califican salen del denominador: 10 de 10 aprueba y 2 quedan para revisión', async () => {
    const { resultado } = await responder([]);
    expect(resultado).toMatchObject({
      aprobado: true,
      puntaje: 10,
      total: 10,
      notaMinima: 10,
      nota: 10,
      desempeno: 'alto',
      pendientesRevision: 2,
    });
  });

  it('mínimo 10 de 12 con 2 para revisar: 9 de 10 aprueba (9 × 12 = 108 ≥ 10 × 10 = 100)', async () => {
    const { resultado } = await responder([2]);
    expect(resultado).toMatchObject({ aprobado: true, puntaje: 9, total: 10, minimoParaAprobar: 9, nota: 9, desempeno: 'alto' });
  });

  it('8 de 10 no aprueba (8 × 12 = 96 < 100): desempeño bueno y le quedan 2 intentos', async () => {
    const { resultado } = await responder([2, 3]);
    expect(resultado).toMatchObject({ aprobado: false, puntaje: 8, total: 10, nota: 8, desempeno: 'bueno', intentosRestantes: 2 });
  });

  it('una respuesta que no encaja con su tipo → 400 y el intento sigue abierto', async () => {
    const { services, intento } = await intentoAbierto();
    const respuestas = intento.preguntas.map((p) => respuesta093(p, true));
    respuestas[0] = { preguntaId: PREGUNTAS_093[0]?.id ?? '', opcionIds: [] };
    await expect(
      services.evaluacion.enviarRespuestas(SESION, intento.intentoId, { intentoId: intento.intentoId, respuestas }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('las preguntas sin calificar (1 y 7) quedan para la revisión del responsable', async () => {
    const { services, intento, repos } = await intentoAbierto();
    await services.evaluacion.enviarRespuestas(SESION, intento.intentoId, {
      intentoId: intento.intentoId,
      respuestas: intento.preguntas.map((p) => respuesta093(p, true)),
    });
    const revision = await repos.evaluacion.listRespuestasParaRevision(TRABAJADOR.id, CURSO_093.id);
    expect(revision.map((r) => r.preguntaId)).toEqual([uuid(101), uuid(107)]);
    expect(revision[0]?.texto).toMatch(/2012/);
    expect(revision[1]?.opciones).toEqual(['Opción 107.1', 'Opción 107.2']);
  });

  it('el detalle del panel trae esas respuestas para revisión', async () => {
    const { services, intento } = await intentoAbierto();
    await services.evaluacion.enviarRespuestas(SESION, intento.intentoId, {
      intentoId: intento.intentoId,
      respuestas: intento.preguntas.map((p) => respuesta093(p, true)),
    });
    const admin = {
      adminId: ADMIN.id,
      email: ADMIN.email,
      nombre: ADMIN.nombre,
      empresaId: EMPRESA.id,
      empresaNombre: EMPRESA.nombre,
      codigoEmpresa: 'VOLADOR',
      rol: 'sst' as const,
    };
    const detalle = await services.admin.detalle(admin, TRABAJADOR.id);
    expect(detalle.revision.map((r) => r.enunciado)).toEqual(['SST-FOR-093 pregunta 1', 'SST-FOR-093 pregunta 7']);
    expect(detalle.intentos[0]).toMatchObject({ puntaje: 10, total: 10, aprobado: true });
  });

  /** Abre un intento con el curso del formato cambiado (`cambios`) y, opcionalmente, otras preguntas. */
  async function abrirCon(cambios: Partial<typeof CURSO_093>, preguntas: readonly PreguntaConOpciones[] = PREGUNTAS_093) {
    const reloj = relojEn('2026-12-06T15:00:00.000Z');
    const memoria = crearRepositoriosEnMemoria(reloj.ahora, [{ ...CURSO_093, ...cambios }, CURSO_POLITICAS], preguntas, PROGRAMA_MODULOS);
    const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
    await memoria.completarVideo(TRABAJADOR.id, CURSO_093.id);
    return { services, abrir: () => services.evaluacion.iniciarIntento(SESION, CURSO_093.id) };
  }
  const noDisponible = { status: 404, codigo: 'evaluacion_no_disponible' };

  it('2 para revisar y nota mínima 10 de 12: abre y se aprueba con 9 de 10', async () => {
    const { services, abrir } = await abrirCon({});
    const intento = await abrir();
    expect(intento.preguntas.filter((p) => !p.califica)).toHaveLength(2);
    const resultado = await services.evaluacion.enviarRespuestas(SESION, intento.intentoId, {
      intentoId: intento.intentoId,
      respuestas: intento.preguntas.map((p) => respuesta093(p, p.id !== P(2).id)),
    });
    expect(resultado).toMatchObject({ aprobado: true, puntaje: 9, total: 10 });
  });

  it('nota mínima mayor que las calificables (11 de 12 con 10 calificables): abre; ya no la bloquea', async () => {
    const { abrir } = await abrirCon({ notaMinima: 11 });
    await expect(abrir()).resolves.toMatchObject({ intentoNumero: 1 });
  });

  it('el banco no alcanza para preguntasPorIntento → evaluación no disponible', async () => {
    const { abrir } = await abrirCon({ preguntasPorIntento: 13 });
    await expect(abrir()).rejects.toMatchObject(noDisponible);
  });

  it('un intento sin ninguna pregunta calificable → evaluación no disponible', async () => {
    const sinCalificar = PREGUNTAS_093.filter((p) => p.tipo === 'abierta' || p.califica === false);
    const { abrir } = await abrirCon({ preguntasPorIntento: 2, notaMinima: 1 }, sinCalificar);
    await expect(abrir()).rejects.toMatchObject(noDisponible);
  });
});
