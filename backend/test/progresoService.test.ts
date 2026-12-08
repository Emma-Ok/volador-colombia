import type { SesionTrabajador } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { AppError } from '../src/dominio/errores.ts';
import { createServices } from '../src/aplicacion/index.ts';
import { calcularHeartbeat, porcentajeDe } from '../src/dominio/progreso.ts';
import { ACT, CONFIG_PRUEBAS, CURSO, OTRA_EMPRESA_ID, PROGRAMA, TRABAJADOR, crearRepositoriosEnMemoria, relojEn } from './fakes.ts';

const T0 = '2026-12-05T10:00:00.000Z';
const CURSO_REGLAS = { duracionSeg: 100, porcentajeMinimo: 95 };
const ESTADO_INICIAL = { segundosVistos: 0, maxPosicion: 0, completadoAt: null, updatedAt: T0 };
const segDespues = (s: number) => new Date(Date.parse(T0) + s * 1000);

const SESION: SesionTrabajador = {
  trabajadorId: TRABAJADOR.id,
  empresaId: TRABAJADOR.empresaId,
  nombre: TRABAJADOR.nombre,
  audiencia: 'trabajador',
};

describe('calcularHeartbeat — casos válidos', () => {
  it('suma el delta y calcula el porcentaje', () => {
    const r = calcularHeartbeat(ESTADO_INICIAL, CURSO_REGLAS, { posicion: 10, delta: 10 }, segDespues(10));
    expect(r).toEqual({ ok: true, cambios: { segundosVistos: 10, maxPosicion: 10, porcentaje: 10, completadoAt: null } });
  });

  it('acepta un delta igual al tiempo transcurrido + 10 % de tolerancia', () => {
    const r = calcularHeartbeat(ESTADO_INICIAL, CURSO_REGLAS, { posicion: 11, delta: 11 }, segDespues(10));
    expect(r.ok).toBe(true);
  });

  it('acepta un delta pequeño tras una pausa larga (el tiempo transcurrido es solo un tope)', () => {
    const r = calcularHeartbeat(ESTADO_INICIAL, CURSO_REGLAS, { posicion: 3, delta: 3 }, segDespues(3600));
    expect(r).toMatchObject({ ok: true, cambios: { segundosVistos: 3 } });
  });

  it('no supera la duración del video ni el 100%', () => {
    const estado = { ...ESTADO_INICIAL, segundosVistos: 95, maxPosicion: 95 };
    const r = calcularHeartbeat(estado, CURSO_REGLAS, { posicion: 100.4, delta: 10 }, segDespues(10));
    expect(r).toMatchObject({ ok: true, cambios: { segundosVistos: 100, maxPosicion: 100, porcentaje: 100 } });
  });

  it('marca completado al alcanzar el porcentaje mínimo, con la hora del servidor', () => {
    const estado = { ...ESTADO_INICIAL, segundosVistos: 85, maxPosicion: 85 };
    const ahora = segDespues(10);
    const r = calcularHeartbeat(estado, CURSO_REGLAS, { posicion: 95, delta: 10 }, ahora);
    expect(r).toMatchObject({ ok: true, cambios: { porcentaje: 95, completadoAt: ahora.toISOString() } });
  });

  it('no completa por debajo del mínimo', () => {
    const estado = { ...ESTADO_INICIAL, segundosVistos: 84, maxPosicion: 84 };
    const r = calcularHeartbeat(estado, CURSO_REGLAS, { posicion: 94, delta: 10 }, segDespues(10));
    expect(r).toMatchObject({ ok: true, cambios: { porcentaje: 94, completadoAt: null } });
  });

  it('conserva la fecha de completado original en heartbeats posteriores', () => {
    const estado = { ...ESTADO_INICIAL, segundosVistos: 96, maxPosicion: 96, completadoAt: '2026-12-05T09:00:00.000Z' };
    const r = calcularHeartbeat(estado, CURSO_REGLAS, { posicion: 99, delta: 3 }, segDespues(10));
    expect(r).toMatchObject({ ok: true, cambios: { completadoAt: '2026-12-05T09:00:00.000Z' } });
  });

  it('retroceder no reduce maxPosicion', () => {
    const estado = { ...ESTADO_INICIAL, segundosVistos: 40, maxPosicion: 40 };
    const r = calcularHeartbeat(estado, CURSO_REGLAS, { posicion: 12, delta: 10 }, segDespues(10));
    expect(r).toMatchObject({ ok: true, cambios: { segundosVistos: 50, maxPosicion: 40 } });
  });

  it('redondea el porcentaje a dos decimales', () => {
    expect(porcentajeDe(1, 3)).toBe(33.33);
    expect(porcentajeDe(2, 3)).toBe(66.67);
  });
});

describe('calcularHeartbeat — anti-trampa', () => {
  it.each([0, -5])('rechaza delta %d (≤ 0)', (delta) => {
    expect(calcularHeartbeat(ESTADO_INICIAL, CURSO_REGLAS, { posicion: 0, delta }, segDespues(10))).toEqual({
      ok: false,
      motivo: 'delta_no_positivo',
    });
  });

  it('rechaza NaN como delta', () => {
    const r = calcularHeartbeat(ESTADO_INICIAL, CURSO_REGLAS, { posicion: 0, delta: Number.NaN }, segDespues(10));
    expect(r).toEqual({ ok: false, motivo: 'delta_no_positivo' });
  });

  it.each([16, 100])('rechaza delta %d (> 15 s), aunque haya pasado mucho tiempo', (delta) => {
    expect(calcularHeartbeat(ESTADO_INICIAL, CURSO_REGLAS, { posicion: delta, delta }, segDespues(3600))).toEqual({
      ok: false,
      motivo: 'delta_excede_maximo',
    });
  });

  it('rechaza un delta mayor que el tiempo transcurrido + 10 % (latidos falsos o acelerados)', () => {
    expect(calcularHeartbeat(ESTADO_INICIAL, CURSO_REGLAS, { posicion: 10, delta: 10 }, segDespues(4))).toEqual({
      ok: false,
      motivo: 'delta_excede_tiempo_transcurrido',
    });
    // Justo por encima del 10 %: 11,1 s vistos en 10 s reales.
    expect(calcularHeartbeat(ESTADO_INICIAL, CURSO_REGLAS, { posicion: 12, delta: 11.1 }, segDespues(10))).toMatchObject({ ok: false });
  });

  it('velocidad: 2× (20 s de video en 10 s reales) o 1,2× se rechazan; 1× y 1,1× se aceptan', () => {
    const latido = (delta: number) => calcularHeartbeat(ESTADO_INICIAL, CURSO_REGLAS, { posicion: delta, delta }, segDespues(10));
    expect(latido(20)).toMatchObject({ ok: false, motivo: 'delta_excede_maximo' });
    expect(latido(12)).toMatchObject({ ok: false, motivo: 'delta_excede_tiempo_transcurrido' });
    expect(latido(10).ok).toBe(true);
    expect(latido(11).ok).toBe(true);
  });

  it('salto: reportar una posición adelantada no avanza maxPosicion más allá de lo visto + 5 s', () => {
    const estado = { ...ESTADO_INICIAL, segundosVistos: 30, maxPosicion: 30 };
    const r = calcularHeartbeat(estado, CURSO_REGLAS, { posicion: 90, delta: 10 }, segDespues(10));
    expect(r).toMatchObject({ ok: true, cambios: { segundosVistos: 40, maxPosicion: 45, porcentaje: 40 } });
  });

  it('no deja que maxPosicion se adelante más de 5 s sobre lo visto (saltar al final)', () => {
    const r = calcularHeartbeat(ESTADO_INICIAL, CURSO_REGLAS, { posicion: 99, delta: 10 }, segDespues(10));
    expect(r).toMatchObject({ ok: true, cambios: { segundosVistos: 10, maxPosicion: 15, porcentaje: 10 } });
  });

  it('no completa por adelantar: la posición no suma segundos vistos', () => {
    const r = calcularHeartbeat(ESTADO_INICIAL, CURSO_REGLAS, { posicion: 100, delta: 1 }, segDespues(1));
    expect(r).toMatchObject({ ok: true, cambios: { segundosVistos: 1, completadoAt: null } });
  });
});

describe('ProgresoService.registrarHeartbeat', () => {
  async function montar(programa = PROGRAMA) {
    const reloj = relojEn(T0);
    const { repos, progresos, registrosActividad } = crearRepositoriosEnMemoria(reloj.ahora, undefined, undefined, programa);
    const servicio = createServices(repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora }).progreso;
    // Como en la app: el registro se crea al abrir el curso (GET /cursos/:id), en T0.
    await servicio.obtenerOIniciar(TRABAJADOR.id, CURSO);
    return { reloj, servicio, progresos, registrosActividad };
  }

  it('acumula los heartbeats, completa el curso al ver el 95% y marca la actividad y su asistencia', async () => {
    const { reloj, servicio, registrosActividad } = await montar();
    let ultimo;
    for (let visto = 0; visto < 95; visto += 10) {
      reloj.avanzar(10);
      ultimo = await servicio.registrarHeartbeat(SESION, { cursoId: CURSO.id, posicion: visto + 10, delta: 10 });
      if (!ultimo.completado) expect(registrosActividad.get(`${TRABAJADOR.id}:${ACT.video}`)).toBeUndefined();
    }
    expect(ultimo).toEqual({ cursoId: CURSO.id, segundosVistos: 100, maxPosicion: 100, porcentaje: 100, completado: true });
    expect(registrosActividad.get(`${TRABAJADOR.id}:${ACT.video}`)).toMatchObject({ estado: 'completada' });
    expect(registrosActividad.get(`${TRABAJADOR.id}:${ACT.asistenciaVideo}`)).toMatchObject({ estado: 'completada' });
  });

  it('depende_de: un video bloqueado no puede empezar (409 actividad_bloqueada)', async () => {
    const bloqueado = {
      ...PROGRAMA,
      secciones: PROGRAMA.secciones.map((s) => ({
        ...s,
        actividades: s.actividades.map((a) => (a.id === ACT.video ? { ...a, dependeDe: ACT.formato1 } : a)),
      })),
    };
    const { reloj, servicio } = await montar(bloqueado);
    reloj.avanzar(10);
    await expect(servicio.registrarHeartbeat(SESION, { cursoId: CURSO.id, posicion: 10, delta: 10 })).rejects.toMatchObject({
      status: 409,
      codigo: 'actividad_bloqueada',
    });
  });

  it('el primer heartbeat se mide desde que se abrió el curso (registro creado al consultarlo)', async () => {
    const { reloj, servicio } = await montar();
    reloj.avanzar(5);
    const r = await servicio.registrarHeartbeat(SESION, { cursoId: CURSO.id, posicion: 5, delta: 5 });
    expect(r.segundosVistos).toBe(5);
  });

  it('latidos falsos: un latido por segundo que dice haber visto 10 s se rechaza y no suma nada', async () => {
    const { reloj, servicio, progresos } = await montar();
    reloj.avanzar(10);
    await servicio.registrarHeartbeat(SESION, { cursoId: CURSO.id, posicion: 10, delta: 10 });
    for (let i = 0; i < 5; i++) {
      reloj.avanzar(1);
      const error = await servicio
        .registrarHeartbeat(SESION, { cursoId: CURSO.id, posicion: 20 + i * 10, delta: 10 })
        .catch((e: unknown) => e);
      expect(error).toMatchObject({ status: 400, codigo: 'delta_excede_tiempo_transcurrido' });
    }
    expect([...progresos.values()][0]).toMatchObject({ segundosVistos: 10, maxPosicion: 10 });
  });

  it('a 2× durante un minuto el avance aceptado no supera el tiempo real + 10 %', async () => {
    const { reloj, servicio } = await montar();
    let aceptado = 0;
    for (let i = 0; i < 6; i++) {
      reloj.avanzar(10);
      // El reproductor manipulado reporta lo "visto" a 2× (en partes de 15 s, el máximo por latido).
      for (const delta of [15, 5]) {
        const r = await servicio.registrarHeartbeat(SESION, { cursoId: CURSO.id, posicion: 0, delta }).catch(() => null);
        if (r) aceptado = r.segundosVistos;
      }
    }
    expect(aceptado).toBeLessThanOrEqual(60 * 1.1);
  });

  it('responde 400 con el motivo y no modifica el progreso', async () => {
    const { reloj, servicio, progresos } = await montar();
    reloj.avanzar(10);
    await servicio.registrarHeartbeat(SESION, { cursoId: CURSO.id, posicion: 10, delta: 10 });
    const antes = [...progresos.values()][0];

    reloj.avanzar(10);
    const error = await servicio.registrarHeartbeat(SESION, { cursoId: CURSO.id, posicion: 110, delta: 100 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ status: 400, codigo: 'delta_excede_maximo' });
    expect([...progresos.values()][0]).toEqual(antes);
  });

  it('dos heartbeats simultáneos no suman dos veces: el segundo recibe 409', async () => {
    const { reloj, servicio } = await montar();
    reloj.avanzar(10);
    const resultados = await Promise.allSettled([
      servicio.registrarHeartbeat(SESION, { cursoId: CURSO.id, posicion: 10, delta: 10 }),
      servicio.registrarHeartbeat(SESION, { cursoId: CURSO.id, posicion: 10, delta: 10 }),
    ]);
    const aceptados = resultados.filter((r) => r.status === 'fulfilled');
    const rechazados = resultados.filter((r) => r.status === 'rejected');
    expect(aceptados).toHaveLength(1);
    expect(rechazados[0]).toMatchObject({ reason: { status: 409 } });
  });

  it('404 si el curso es de otra empresa', async () => {
    const { reloj, servicio } = await montar();
    reloj.avanzar(10);
    const otraSesion = { ...SESION, empresaId: OTRA_EMPRESA_ID };
    await expect(servicio.registrarHeartbeat(otraSesion, { cursoId: CURSO.id, posicion: 10, delta: 10 })).rejects.toMatchObject({
      status: 404,
      codigo: 'curso_no_encontrado',
    });
  });
});
