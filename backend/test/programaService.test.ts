import { IdentificacionPayloadSchema, type SesionTrabajador } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { AppError } from '../src/dominio/errores.ts';
import { createServices } from '../src/aplicacion/index.ts';
import {
  actividadesEnOrden,
  calcularEstados,
  calcularProgreso,
  cambiosPorPersistir,
  programaCompleto,
  type FuentesLogros,
} from '../src/dominio/programa.ts';
import {
  ACT,
  CATALOGO,
  CONFIG_PRUEBAS,
  CURSO,
  CURSO_POLITICAS,
  OTRA_EMPRESA_ID,
  OTRO_TRABAJADOR,
  PROGRAMA,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
  versionUnoDe,
  esErr,
  valor,
} from './fakes.ts';

const SESION: SesionTrabajador = {
  trabajadorId: TRABAJADOR.id,
  empresaId: TRABAJADOR.empresaId,
  nombre: TRABAJADOR.nombre,
  audiencia: 'trabajador',
};
const ACTIVIDADES = actividadesEnOrden(PROGRAMA);
const T = '2026-12-05T15:00:00.000Z';
const SIN_LOGROS: FuentesLogros = {
  videos: new Map(),
  intentos: new Map(),
  peligros: new Map(),
  registros: new Map(),
  formatos: new Map(),
};

function montar() {
  const reloj = relojEn(T);
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  return { ...memoria, reloj, services, servicio: services.programa };
}

async function rechazo(promesa: Promise<unknown>): Promise<AppError> {
  const error = await promesa.then(
    (v) => (esErr(v) ? v.error : null),
    (e: unknown) => e,
  );
  if (!(error instanceof AppError)) throw new Error('se esperaba un AppError');
  return error;
}

describe('reglas puras del programa', () => {
  it('orden: secciones y actividades por su `orden`', () => {
    expect(ACTIVIDADES.map((a) => a.id)).toEqual([
      ACT.formato1,
      ACT.formato2,
      ACT.video,
      ACT.videoPoliticas,
      ACT.peligros,
      ACT.enlace,
      ACT.evaluacion,
      ACT.asistenciaVideo,
      ACT.asistenciaPoliticas,
      ACT.asistenciaPeligros,
    ]);
  });

  it('sin logros: todo pendiente; bloqueadas solo las que tienen una dependencia sin completar', () => {
    const estados = calcularEstados(ACTIVIDADES, SIN_LOGROS);
    expect(estados.every((e) => e.estado === 'pendiente' && e.completadaAt === null)).toBe(true);
    expect(estados.filter((e) => e.bloqueada).map((e) => e.actividadId)).toEqual([ACT.peligros, ACT.evaluacion]);
    expect(calcularProgreso(ACTIVIDADES, estados, null)).toEqual({
      completadas: 0,
      total: 10,
      porcentaje: 0,
      siguienteActividadId: ACT.formato1,
      certificado: { disponible: false, codigo: null },
    });
  });

  it('video: en progreso con segundos vistos; completado desbloquea la evaluación y marca su asistencia', () => {
    const avance = calcularEstados(ACTIVIDADES, {
      ...SIN_LOGROS,
      videos: new Map([[CURSO.id, { segundosVistos: 30, completadoAt: null }]]),
    });
    expect(avance.find((e) => e.actividadId === ACT.video)?.estado).toBe('en_progreso');
    expect(avance.find((e) => e.actividadId === ACT.asistenciaVideo)?.estado).toBe('pendiente');

    const visto = calcularEstados(ACTIVIDADES, {
      ...SIN_LOGROS,
      videos: new Map([[CURSO.id, { segundosVistos: 100, completadoAt: T }]]),
    });
    expect(visto.find((e) => e.actividadId === ACT.video)).toMatchObject({ estado: 'completada', completadaAt: T });
    expect(visto.find((e) => e.actividadId === ACT.asistenciaVideo)).toMatchObject({ estado: 'completada', completadaAt: T });
    expect(visto.find((e) => e.actividadId === ACT.evaluacion)?.bloqueada).toBe(false);
    // "Siguiente" salta lo bloqueado y las asistencias.
    expect(calcularProgreso(ACTIVIDADES, visto, null).siguienteActividadId).toBe(ACT.formato1);
  });

  it('completo = todas las obligatorias (el enlace opcional no cuenta)', () => {
    const fuentes: FuentesLogros = {
      videos: new Map([
        [CURSO.id, { segundosVistos: 100, completadoAt: T }],
        [CURSO_POLITICAS.id, { segundosVistos: 100, completadoAt: T }],
      ]),
      intentos: new Map([
        [
          CURSO.id,
          [
            {
              id: 'x',
              trabajadorId: TRABAJADOR.id,
              cursoId: CURSO.id,
              versionId: versionUnoDe(CURSO.id),
              preguntasIds: [],
              iniciadoAt: T,
              finalizadoAt: T,
              puntaje: 9,
              total: 10,
              aprobado: true,
              archivado: false,
            },
          ],
        ],
      ]),
      peligros: new Map([[CURSO.id, T]]),
      registros: new Map(
        [ACT.formato1, ACT.formato2].map((id) => [
          id,
          { trabajadorId: TRABAJADOR.id, actividadId: id, estado: 'completada' as const, completadaAt: T },
        ]),
      ),
      formatos: new Map(),
    };
    const estados = calcularEstados(ACTIVIDADES, fuentes);
    expect(programaCompleto(ACTIVIDADES, estados)).toBe(true);
    expect(calcularProgreso(ACTIVIDADES, estados, null)).toMatchObject({ completadas: 9, siguienteActividadId: ACT.enlace });
    expect(
      programaCompleto(
        ACTIVIDADES,
        estados.map((e) => (e.actividadId === ACT.formato2 ? { ...e, estado: 'pendiente' } : e)),
      ),
    ).toBe(false);
  });

  it('persistir: solo los automáticos que cambiaron; nunca formatos ni enlaces', () => {
    const estados = calcularEstados(ACTIVIDADES, {
      ...SIN_LOGROS,
      videos: new Map([[CURSO.id, { segundosVistos: 100, completadoAt: T }]]),
    });
    const cambios = cambiosPorPersistir(TRABAJADOR.id, ACTIVIDADES, estados, new Map());
    expect(cambios.map((c) => c.actividadId)).toEqual([ACT.video, ACT.asistenciaVideo]);
    const yaGuardados = new Map(cambios.map((c) => [c.actividadId, c]));
    expect(cambiosPorPersistir(TRABAJADOR.id, ACTIVIDADES, estados, yaGuardados)).toEqual([]);
  });
});

describe('programaService', () => {
  it('completar un formato: se guarda en el servidor, es idempotente y avanza "siguiente"', async () => {
    const { servicio, registrosActividad, reloj } = montar();
    const r = await servicio.completar(SESION, ACT.formato1);
    expect(r.progreso).toMatchObject({ completadas: 1, siguienteActividadId: ACT.formato2 });
    expect(registrosActividad.get(`${TRABAJADOR.id}:${ACT.formato1}`)).toMatchObject({ estado: 'completada', completadaAt: T });
    reloj.avanzar(60);
    await servicio.completar(SESION, ACT.formato1);
    // La fecha original se conserva.
    expect(registrosActividad.get(`${TRABAJADOR.id}:${ACT.formato1}`)?.completadaAt).toBe(T);
    // El de otra persona no cambia.
    const otra = await servicio.obtener({ ...SESION, trabajadorId: OTRO_TRABAJADOR.id });
    expect(otra.progreso.completadas).toBe(0);
  });

  it('completar: 409 si es automática, 409 si está bloqueada, 404 si no existe o es de otra empresa', async () => {
    const { servicio } = montar();
    for (const id of [ACT.video, ACT.evaluacion, ACT.peligros, ACT.asistenciaVideo]) {
      const error = await rechazo(servicio.completar(SESION, id));
      expect([error.status, error.codigo], id).toEqual([409, 'actividad_automatica']);
    }
    expect((await rechazo(servicio.completar(SESION, 'aaaaaaaa-0000-4000-8000-000000009999'))).status).toBe(404);
    const ajena = await rechazo(servicio.completar({ ...SESION, empresaId: OTRA_EMPRESA_ID }, ACT.formato1));
    expect(ajena.status).toBe(404);
  });

  it('completar respeta depende_de en formatos y enlaces', async () => {
    const reloj = relojEn(T);
    const programa = {
      ...PROGRAMA,
      secciones: PROGRAMA.secciones.map((s) => ({
        ...s,
        actividades: s.actividades.map((a) => (a.id === ACT.formato2 ? { ...a, dependeDe: ACT.formato1 } : a)),
      })),
    };
    const memoria = crearRepositoriosEnMemoria(reloj.ahora, undefined, undefined, programa);
    const { programa: servicio } = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
    const error = await rechazo(servicio.completar(SESION, ACT.formato2));
    expect([error.status, error.codigo, error.message]).toEqual([409, 'actividad_bloqueada', 'Primero completa «Formato 1».']);
    await servicio.completar(SESION, ACT.formato1);
    expect((await servicio.completar(SESION, ACT.formato2)).progreso.completadas).toBe(2);
  });

  it('sin programa activo: 404 programa_no_encontrado; los servicios de curso siguen sin bloqueos', async () => {
    const reloj = relojEn(T);
    const memoria = crearRepositoriosEnMemoria(reloj.ahora, undefined, undefined, null);
    const { programa } = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
    const error = await rechazo(programa.obtener(SESION));
    expect([error.status, error.codigo]).toEqual([404, 'programa_no_encontrado']);
    expect(await programa.sincronizar(SESION)).toBeNull();
    expect(await programa.verificarDisponible(SESION, 'video', CURSO.id)).toBeNull();
  });

  it('certificado: solo al completar todo; snapshot del programa; idempotente; sincronizar lo recupera', async () => {
    const { services, servicio, certificados, aprobarEvaluacion, completarVideo } = montar();
    await aprobarEvaluacion(TRABAJADOR.id, CURSO.id);
    await completarVideo(TRABAJADOR.id, CURSO_POLITICAS.id);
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
    await servicio.completar(SESION, ACT.formato1);
    expect(certificados).toHaveLength(0);

    const final = await servicio.completar(SESION, ACT.formato2);
    expect(final.progreso).toMatchObject({ completadas: 9, total: 10, certificado: { disponible: true } });
    expect(certificados).toHaveLength(1);
    expect(certificados[0]).toMatchObject({
      programaId: PROGRAMA.id,
      cursoId: CURSO.id,
      datos: { curso: 'Inducción SG-SST · Proyecto Cobrasco', requiere_peligros: true, puntaje: 10, total: 10 },
    });
    expect(await servicio.sincronizar(SESION)).toBe(final.progreso.certificado.codigo);
    expect(certificados).toHaveLength(1);

    // Revocado: deja de estar disponible y no se emite otro.
    const emitido = certificados[0];
    if (!emitido) throw new Error('sin certificado');
    certificados[0] = { ...emitido, revocado: true };
    const revocado = await servicio.obtener(SESION);
    expect(revocado.progreso.certificado).toEqual({ disponible: false, codigo: null });
    expect(certificados).toHaveLength(1);
  });
});
