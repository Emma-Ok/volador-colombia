import { pasoActual } from '@volador/shared/reglas';
import { IdentificacionPayloadSchema, type ActividadModulo, type SesionTrabajador } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createServices } from '../src/aplicacion/index.ts';
import { actividadDeEvaluacion, actividadesEnOrden, calcularEstados, pasosModulo, type FuentesLogros } from '../src/dominio/programa.ts';
import type { Intento } from '../src/puertos/evaluacion.ts';
import {
  CATALOGO,
  CONFIG_PRUEBAS,
  CURSO,
  CURSO_POLITICAS,
  MOD,
  PROGRAMA_MODULOS,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
  respuestasPara,
  versionUnoDe,
  valor,
} from './fakes.ts';

/**
 * Módulos unificados (0008): un módulo = video → evaluación → peligros → asistencia automática, en una sola
 * actividad del programa. El paso en el que se retoma lo decide el servidor.
 */

const SESION: SesionTrabajador = {
  trabajadorId: TRABAJADOR.id,
  empresaId: TRABAJADOR.empresaId,
  nombre: TRABAJADOR.nombre,
  audiencia: 'trabajador',
};
const T1 = '2026-12-05T15:00:00.000Z';
const T2 = '2026-12-05T15:20:00.000Z';
const T3 = '2026-12-05T15:40:00.000Z';

const ACTIVIDADES = actividadesEnOrden(PROGRAMA_MODULOS);
const INDUCCION = ACTIVIDADES.find((a): a is ActividadModulo => a.id === MOD.induccion);
const POLITICAS = ACTIVIDADES.find((a): a is ActividadModulo => a.id === MOD.politicas);
if (!INDUCCION || !POLITICAS) throw new Error('fixture sin módulos');

function intento(parcial: Partial<Intento>): Intento {
  return {
    id: 'eeeeeeee-0000-4000-8000-000000000001',
    trabajadorId: TRABAJADOR.id,
    cursoId: CURSO.id,
    versionId: versionUnoDe(CURSO.id),
    preguntasIds: [],
    iniciadoAt: T1,
    finalizadoAt: null,
    puntaje: null,
    total: null,
    aprobado: null,
    archivado: false,
    ...parcial,
  };
}

function fuentes(parcial: Partial<FuentesLogros>): FuentesLogros {
  return { videos: new Map(), intentos: new Map(), peligros: new Map(), registros: new Map(), formatos: new Map(), ...parcial };
}

describe('pasos de un módulo (lógica pura)', () => {
  it('sin avance: todo pendiente y se retoma en el video', () => {
    const pasos = pasosModulo(INDUCCION, fuentes({}));
    expect(pasos.map((p) => p.paso)).toEqual(['video', 'evaluacion', 'peligros', 'asistencia']);
    expect(pasos.every((p) => p.estado === 'pendiente')).toBe(true);
    expect(pasoActual(pasos)).toBe('video');
  });

  it('retoma del stepper: video a medias → video; video completo → evaluación; aprobada → peligros', () => {
    const aMedias = fuentes({ videos: new Map([[CURSO.id, { segundosVistos: 30, completadoAt: null }]]) });
    expect(pasoActual(pasosModulo(INDUCCION, aMedias))).toBe('video');

    const videoListo = fuentes({ videos: new Map([[CURSO.id, { segundosVistos: 100, completadoAt: T1 }]]) });
    expect(pasoActual(pasosModulo(INDUCCION, videoListo))).toBe('evaluacion');

    // Un intento reprobado (o abierto) deja la evaluación en progreso: se retoma ahí.
    const reprobada = fuentes({
      videos: videoListo.videos,
      intentos: new Map([[CURSO.id, [intento({ finalizadoAt: T2, puntaje: 5, total: 10, aprobado: false })]]]),
    });
    const pasosReprobada = pasosModulo(INDUCCION, reprobada);
    expect(pasosReprobada.find((p) => p.paso === 'evaluacion')?.estado).toBe('en_progreso');
    expect(pasoActual(pasosReprobada)).toBe('evaluacion');

    const aprobada = fuentes({
      videos: videoListo.videos,
      intentos: new Map([[CURSO.id, [intento({ finalizadoAt: T2, puntaje: 10, total: 12, aprobado: true })]]]),
    });
    expect(pasoActual(pasosModulo(INDUCCION, aprobada))).toBe('peligros');
  });

  it('asistencia automática: se registra sola al terminar, con la fecha del último paso', () => {
    const todo = fuentes({
      videos: new Map([[CURSO.id, { segundosVistos: 100, completadoAt: T1 }]]),
      intentos: new Map([[CURSO.id, [intento({ finalizadoAt: T2, puntaje: 10, total: 12, aprobado: true })]]]),
      peligros: new Map([[CURSO.id, T3]]),
    });
    const pasos = pasosModulo(INDUCCION, todo);
    expect(pasos.at(-1)).toEqual({ paso: 'asistencia', estado: 'completada', completadaAt: T3 });
    expect(pasoActual(pasos)).toBe('completado');

    // Módulo de solo video: la asistencia sigue al video.
    const soloVideo = pasosModulo(
      POLITICAS,
      fuentes({ videos: new Map([[CURSO_POLITICAS.id, { segundosVistos: 100, completadoAt: T2 }]]) }),
    );
    expect(soloVideo.map((p) => p.paso)).toEqual(['video', 'asistencia']);
    expect(soloVideo.at(-1)).toEqual({ paso: 'asistencia', estado: 'completada', completadaAt: T2 });
  });

  it('el módulo cuenta como una actividad: completo solo con la asistencia; en progreso con cualquier paso', () => {
    const videoListo = fuentes({ videos: new Map([[CURSO.id, { segundosVistos: 100, completadoAt: T1 }]]) });
    const estados = calcularEstados(ACTIVIDADES, videoListo);
    const induccion = estados.find((e) => e.actividadId === MOD.induccion);
    expect(induccion).toMatchObject({ estado: 'en_progreso', completadaAt: null });
    expect(induccion?.pasos?.map((p) => p.estado)).toEqual(['completada', 'pendiente', 'pendiente', 'pendiente']);
    // Los formatos no tienen pasos.
    expect(estados.find((e) => e.actividadId === MOD.formato1)?.pasos).toBeNull();
    // El curso de la evaluación del programa es el del módulo con evaluación.
    expect(actividadDeEvaluacion(ACTIVIDADES)?.id).toBe(MOD.induccion);
  });
});

describe('programa con módulos (servicios)', () => {
  function montar() {
    const reloj = relojEn(T1);
    const memoria = crearRepositoriosEnMemoria(reloj.ahora, undefined, undefined, PROGRAMA_MODULOS);
    const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
    return { ...memoria, reloj, services };
  }

  it('recorrido completo: video → evaluación → peligros → asistencia; total = formatos + módulos; certificado', async () => {
    const { services, completarVideo, certificados } = montar();
    const inicio = await services.programa.obtener(SESION);
    expect(inicio.progreso).toMatchObject({ completadas: 0, total: 4, siguienteActividadId: MOD.formato1 });

    await services.programa.completar(SESION, MOD.formato1);
    await services.programa.completar(SESION, MOD.formato2);

    // La evaluación del módulo exige el video.
    await completarVideo(TRABAJADOR.id, CURSO.id);
    const intentoAbierto = await services.evaluacion.iniciarIntento(SESION, CURSO.id);
    const resultado = await services.evaluacion.enviarRespuestas(SESION, intentoAbierto.intentoId, respuestasPara(intentoAbierto, 10));
    expect(resultado.aprobado).toBe(true);

    let pt = await services.programa.obtener(SESION);
    let induccion = pt.estados.find((e) => e.actividadId === MOD.induccion);
    expect(induccion?.estado).toBe('en_progreso');
    expect(induccion?.pasos && pasoActual(induccion.pasos)).toBe('peligros');

    await valor(
      services.peligros.registrar(
        SESION,
        CURSO.id,
        IdentificacionPayloadSchema.parse({
          cursoId: CURSO.id,
          area: 'Frente 1',
          actividad: 'Excavación',
          items: [{ peligroId: CATALOGO[0]?.id, nivelPercibido: 'alto' }],
        }),
      ),
    );
    pt = await services.programa.obtener(SESION);
    induccion = pt.estados.find((e) => e.actividadId === MOD.induccion);
    expect(induccion?.estado).toBe('completada');
    expect(induccion?.pasos?.at(-1)?.estado).toBe('completada');
    expect(certificados).toHaveLength(0); // falta el módulo de políticas

    await completarVideo(TRABAJADOR.id, CURSO_POLITICAS.id);
    pt = await services.programa.obtener(SESION);
    expect(pt.progreso).toMatchObject({ completadas: 4, total: 4, certificado: { disponible: true } });
    expect(certificados[0]).toMatchObject({ programaId: PROGRAMA_MODULOS.id, cursoId: CURSO.id, datos: { requiere_peligros: true } });
  });

  it('un módulo no se marca a mano (409) y el progreso materializado es el del módulo completo', async () => {
    const { services, completarVideo, registrosActividad } = montar();
    await expect(services.programa.completar(SESION, MOD.politicas)).rejects.toMatchObject({ status: 409 });
    await completarVideo(TRABAJADOR.id, CURSO_POLITICAS.id);
    await services.programa.obtener(SESION);
    expect(registrosActividad.get(`${TRABAJADOR.id}:${MOD.politicas}`)).toMatchObject({ estado: 'completada' });
  });

  it('agotar los intentos devuelve el módulo al video (se retoma en el paso 1)', async () => {
    const { services, completarVideo } = montar();
    await completarVideo(TRABAJADOR.id, CURSO.id);
    for (let i = 0; i < CURSO.maxIntentos; i++) {
      const abierto = await services.evaluacion.iniciarIntento(SESION, CURSO.id);
      await services.evaluacion.enviarRespuestas(SESION, abierto.intentoId, respuestasPara(abierto, 0));
    }
    const pt = await services.programa.obtener(SESION);
    const pasos = pt.estados.find((e) => e.actividadId === MOD.induccion)?.pasos ?? [];
    expect(pasoActual(pasos)).toBe('video');
  });
});
