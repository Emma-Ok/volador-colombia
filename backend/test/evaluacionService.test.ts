import type { SesionTrabajador } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { AppError } from '../src/lib/errors.ts';
import { barajar, calificar, preguntaValida, validarRespuestas } from '../src/services/evaluacionService.ts';
import { createServices } from '../src/services/index.ts';
import {
  CONFIG_PRUEBAS,
  CURSO,
  OTRO_TRABAJADOR,
  PREGUNTAS,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
  respuestasPara,
  uuid,
} from './fakes.ts';

const SESION: SesionTrabajador = { trabajadorId: TRABAJADOR.id, empresaId: TRABAJADOR.empresaId, nombre: TRABAJADOR.nombre };
const SESION_OTRO: SesionTrabajador = {
  trabajadorId: OTRO_TRABAJADOR.id,
  empresaId: OTRO_TRABAJADOR.empresaId,
  nombre: OTRO_TRABAJADOR.nombre,
};

/** Generador determinista (congruencial lineal) para barajar de forma reproducible. */
function semilla(valor: number): () => number {
  let estado = valor;
  return () => {
    estado = (estado * 1_103_515_245 + 12_345) % 2 ** 31;
    return estado / 2 ** 31;
  };
}

function montar() {
  const reloj = relojEn('2026-12-05T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora, aleatorio: semilla(7) });
  return { ...memoria, reloj, servicio: services.evaluacion };
}

async function rechazo(promesa: Promise<unknown>): Promise<AppError> {
  const error = await promesa.then(
    () => null,
    (e: unknown) => e,
  );
  if (!(error instanceof AppError)) throw new Error('se esperaba un AppError');
  return error;
}

describe('reglas puras', () => {
  it('barajar devuelve los mismos elementos sin modificar el original', () => {
    const original = [1, 2, 3, 4, 5, 6, 7, 8];
    const barajado = barajar(original, semilla(3));
    expect([...barajado].sort((a, b) => a - b)).toEqual(original);
    expect(original).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('pregunta válida: al menos dos opciones y exactamente una correcta', () => {
    const base = PREGUNTAS[0];
    if (!base) throw new Error('falta la pregunta de prueba');
    expect(preguntaValida(base)).toBe(true);
    expect(preguntaValida({ ...base, opciones: base.opciones.map((o) => ({ ...o, esCorrecta: false })) })).toBe(false);
    expect(preguntaValida({ ...base, opciones: base.opciones.map((o) => ({ ...o, esCorrecta: true })) })).toBe(false);
    expect(preguntaValida({ ...base, opciones: base.opciones.slice(0, 1) })).toBe(false);
  });

  it('calificación: cuenta las respuestas correctas', () => {
    const preguntas = PREGUNTAS.slice(0, 3);
    const todas = preguntas.map((p, i) => ({ preguntaId: p.id, opcionId: uuid(i + 1, 1) }));
    expect(calificar(preguntas, todas)).toBe(3);
    expect(calificar(preguntas, [...todas.slice(0, 2), { preguntaId: uuid(3), opcionId: uuid(3, 4) }])).toBe(2);
    expect(calificar(preguntas, preguntas.map((p, i) => ({ preguntaId: p.id, opcionId: uuid(i + 1, 2) })))).toBe(0);
  });

  it('respuestas: exactamente una por pregunta del intento y con opciones de esa pregunta', () => {
    const preguntas = PREGUNTAS.slice(0, 2);
    const ids = preguntas.map((p) => p.id);
    const ok = [
      { preguntaId: uuid(2), opcionId: uuid(2, 3) },
      { preguntaId: uuid(1), opcionId: uuid(1, 1) },
    ];
    // Se devuelven en el orden del intento.
    expect(validarRespuestas(ids, preguntas, ok)).toEqual([ok[1], ok[0]]);
    expect(validarRespuestas(ids, preguntas, ok.slice(0, 1))).toBeNull();
    expect(validarRespuestas(ids, preguntas, [...ok, { preguntaId: uuid(1), opcionId: uuid(1, 2) }])).toBeNull();
    expect(validarRespuestas(ids, preguntas, [ok[0]!, { preguntaId: uuid(3), opcionId: uuid(3, 1) }])).toBeNull();
    expect(validarRespuestas(ids, preguntas, [ok[0]!, { preguntaId: uuid(1), opcionId: uuid(2, 1) }])).toBeNull();
  });
});

describe('evaluacionService', () => {
  it('estado inicial: video pendiente, evaluación bloqueada, peligros no aplica, certificado bloqueado', async () => {
    const { servicio } = montar();
    expect(await servicio.estado(SESION, CURSO.id)).toEqual({
      video: 'pendiente',
      evaluacion: 'bloqueada',
      peligros: 'no_aplica',
      certificado: 'bloqueado',
      certificadoCodigo: null,
    });
  });

  it('intento: exige el video completado (409)', async () => {
    const { servicio } = montar();
    const error = await rechazo(servicio.iniciarIntento(SESION, CURSO.id));
    expect(error.status).toBe(409);
    expect(error.code).toBe('video_pendiente');
  });

  it('intento: 10 preguntas al azar sin es_correcta; reabrir devuelve las mismas preguntas', async () => {
    const { servicio, completarVideo } = montar();
    await completarVideo(TRABAJADOR.id, CURSO.id);
    const intento = await servicio.iniciarIntento(SESION, CURSO.id);
    expect(intento).toMatchObject({ intentoNumero: 1, maxIntentos: 3 });
    expect(intento.preguntas).toHaveLength(10);
    expect(new Set(intento.preguntas.map((p) => p.id)).size).toBe(10);
    expect(JSON.stringify(intento)).not.toMatch(/correcta|esCorrecta|es_correcta/i);
    for (const pregunta of intento.preguntas) {
      for (const opcion of pregunta.opciones) expect(Object.keys(opcion).sort()).toEqual(['id', 'texto']);
    }

    const otraVez = await servicio.iniciarIntento(SESION, CURSO.id);
    expect(otraVez.intentoId).toBe(intento.intentoId);
    expect(otraVez.preguntas.map((p) => p.id)).toEqual(intento.preguntas.map((p) => p.id));
  });

  it('aprobar (8/10): cierra el intento, emite el certificado y el estado lo refleja', async () => {
    const { servicio, completarVideo, certificados } = montar();
    await completarVideo(TRABAJADOR.id, CURSO.id);
    const intento = await servicio.iniciarIntento(SESION, CURSO.id);
    const resultado = await servicio.enviarRespuestas(SESION, intento.intentoId, respuestasPara(intento, 8));
    expect(resultado).toMatchObject({ aprobado: true, puntaje: 8, total: 10, notaMinima: 8, intentosRestantes: 2, debeReverVideo: false });
    expect(resultado.certificadoCodigo).toMatch(/^VC-2026-[A-HJ-NP-Z2-9]{8}$/);
    expect(JSON.stringify(resultado)).not.toMatch(/correcta/i);
    expect(certificados).toHaveLength(1);

    expect(await servicio.estado(SESION, CURSO.id)).toEqual({
      video: 'completado',
      evaluacion: 'aprobada',
      peligros: 'no_aplica',
      certificado: 'disponible',
      certificadoCodigo: resultado.certificadoCodigo,
    });
    // Ya aprobó: no abre otro intento.
    const error = await rechazo(servicio.iniciarIntento(SESION, CURSO.id));
    expect([error.status, error.code]).toEqual([409, 'evaluacion_aprobada']);
  });

  it('reprobar (7/10): cuenta intentos restantes; el intento cerrado no se vuelve a calificar', async () => {
    const { servicio, completarVideo } = montar();
    await completarVideo(TRABAJADOR.id, CURSO.id);
    const intento = await servicio.iniciarIntento(SESION, CURSO.id);
    const resultado = await servicio.enviarRespuestas(SESION, intento.intentoId, respuestasPara(intento, 7));
    expect(resultado).toEqual({
      aprobado: false,
      puntaje: 7,
      total: 10,
      notaMinima: 8,
      intentosRestantes: 2,
      certificadoCodigo: null,
      peligrosPendiente: false,
      debeReverVideo: false,
    });
    const repetido = await rechazo(servicio.enviarRespuestas(SESION, intento.intentoId, respuestasPara(intento, 10)));
    expect([repetido.status, repetido.code]).toEqual([409, 'intento_cerrado']);

    const segundo = await servicio.iniciarIntento(SESION, CURSO.id);
    expect(segundo.intentoNumero).toBe(2);
    expect(segundo.intentoId).not.toBe(intento.intentoId);
  });

  it('respuestas que no corresponden exactamente a las preguntas del intento → 400', async () => {
    const { servicio, completarVideo } = montar();
    await completarVideo(TRABAJADOR.id, CURSO.id);
    const intento = await servicio.iniciarIntento(SESION, CURSO.id);
    const completas = respuestasPara(intento, 10);
    const faltante = { ...completas, respuestas: completas.respuestas.slice(1) };
    expect((await rechazo(servicio.enviarRespuestas(SESION, intento.intentoId, faltante))).status).toBe(400);
    const otroIntento = { ...completas, intentoId: uuid(7777) };
    expect((await rechazo(servicio.enviarRespuestas(SESION, intento.intentoId, otroIntento))).status).toBe(400);
  });

  it('intento ajeno → 403', async () => {
    const { servicio, completarVideo } = montar();
    await completarVideo(TRABAJADOR.id, CURSO.id);
    const intento = await servicio.iniciarIntento(SESION, CURSO.id);
    const error = await rechazo(servicio.enviarRespuestas(SESION_OTRO, intento.intentoId, respuestasPara(intento, 10)));
    expect([error.status, error.code]).toEqual([403, 'intento_ajeno']);
  });

  it('agotar los 3 intentos: reinicia el video, archiva los intentos y da 3 nuevos tras volver a verlo', async () => {
    const { servicio, completarVideo, progresos, intentos } = montar();
    await completarVideo(OTRO_TRABAJADOR.id, CURSO.id);

    for (const restantes of [2, 1]) {
      const intento = await servicio.iniciarIntento(SESION_OTRO, CURSO.id);
      const r = await servicio.enviarRespuestas(SESION_OTRO, intento.intentoId, respuestasPara(intento, 3));
      expect(r).toMatchObject({ aprobado: false, intentosRestantes: restantes, debeReverVideo: false });
    }
    const tercero = await servicio.iniciarIntento(SESION_OTRO, CURSO.id);
    expect(tercero.intentoNumero).toBe(3);
    const final = await servicio.enviarRespuestas(SESION_OTRO, tercero.intentoId, respuestasPara(tercero, 3));
    expect(final).toMatchObject({ aprobado: false, intentosRestantes: 0, debeReverVideo: true, certificadoCodigo: null });

    expect(progresos.get(`${OTRO_TRABAJADOR.id}:${CURSO.id}`)).toMatchObject({
      segundosVistos: 0,
      maxPosicion: 0,
      porcentaje: 0,
      completadoAt: null,
    });
    expect(intentos.filter((i) => i.trabajadorId === OTRO_TRABAJADOR.id).every((i) => i.archivado)).toBe(true);
    expect(await servicio.estado(SESION_OTRO, CURSO.id)).toMatchObject({ video: 'pendiente', evaluacion: 'bloqueada' });
    const sinVideo = await rechazo(servicio.iniciarIntento(SESION_OTRO, CURSO.id));
    expect(sinVideo.code).toBe('video_pendiente');

    await completarVideo(OTRO_TRABAJADOR.id, CURSO.id);
    const nuevo = await servicio.iniciarIntento(SESION_OTRO, CURSO.id);
    expect(nuevo).toMatchObject({ intentoNumero: 1, maxIntentos: 3 });
  });

  it('límite de intentos: si los 3 están cerrados sin reinicio, 403 intentos_agotados', async () => {
    const reloj = relojEn('2026-12-05T15:00:00.000Z');
    const memoria = crearRepositoriosEnMemoria(reloj.ahora);
    // Simula intentos agotados sin que se haya aplicado el reinicio (p. ej. un fallo a mitad).
    const repos = { ...memoria.repos, progreso: { ...memoria.repos.progreso, reiniciar: async () => undefined } };
    const evaluacion = { ...memoria.repos.evaluacion, archivarIntentos: async () => undefined };
    const { evaluacion: servicio } = createServices(
      { ...repos, evaluacion },
      { ...CONFIG_PRUEBAS, ahora: reloj.ahora, aleatorio: semilla(1) },
    );
    await memoria.completarVideo(TRABAJADOR.id, CURSO.id);
    for (let i = 0; i < 3; i++) {
      const intento = await servicio.iniciarIntento(SESION, CURSO.id);
      await servicio.enviarRespuestas(SESION, intento.intentoId, respuestasPara(intento, 0));
    }
    const error = await rechazo(servicio.iniciarIntento(SESION, CURSO.id));
    expect([error.status, error.code]).toEqual([403, 'intentos_agotados']);
    expect(await servicio.estado(SESION, CURSO.id)).toMatchObject({ evaluacion: 'agotada' });
  });

  it('sin suficientes preguntas válidas la evaluación no se publica (404)', async () => {
    const reloj = relojEn('2026-12-05T15:00:00.000Z');
    const memoria = crearRepositoriosEnMemoria(reloj.ahora, [CURSO], PREGUNTAS.slice(0, 9));
    const { evaluacion: servicio } = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
    await memoria.completarVideo(TRABAJADOR.id, CURSO.id);
    const error = await rechazo(servicio.iniciarIntento(SESION, CURSO.id));
    expect([error.status, error.code]).toEqual([404, 'evaluacion_no_disponible']);
  });

  it('requiere_peligros: el paso 3 deja de ser "no aplica"', async () => {
    const reloj = relojEn('2026-12-05T15:00:00.000Z');
    const memoria = crearRepositoriosEnMemoria(reloj.ahora, [{ ...CURSO, requierePeligros: true }]);
    const { evaluacion: servicio } = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
    expect((await servicio.estado(SESION, CURSO.id)).peligros).toBe('bloqueada');
  });
});
