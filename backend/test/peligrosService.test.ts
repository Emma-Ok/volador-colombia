import { IdentificacionPayloadSchema, type SesionTrabajador } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { AppError } from '../src/dominio/errores.ts';
import { createServices } from '../src/aplicacion/index.ts';
import {
  ACT,
  CATALOGO,
  CONFIG_PRUEBAS,
  CURSO,
  CURSO_POLITICAS,
  PROGRAMA,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
  respuestasPara,
  esErr,
  valor,
} from './fakes.ts';

const SESION: SesionTrabajador = {
  trabajadorId: TRABAJADOR.id,
  empresaId: TRABAJADOR.empresaId,
  nombre: TRABAJADOR.nombre,
  audiencia: 'trabajador',
};
const [RUIDO, POSTURAS, ALTURAS, INACTIVO] = CATALOGO;

/** Programa sin la actividad de peligros (ni su asistencia). */
const PROGRAMA_SIN_PELIGROS = {
  ...PROGRAMA,
  secciones: PROGRAMA.secciones.map((s) => ({
    ...s,
    actividades: s.actividades.filter((a) => a.id !== ACT.peligros && a.id !== ACT.asistenciaPeligros),
  })),
};

function payload(items = [RUIDO, ALTURAS]) {
  return IdentificacionPayloadSchema.parse({
    cursoId: CURSO.id,
    area: '  Frente 3, torre B  ',
    actividad: 'Armado de formaleta',
    observaciones: '',
    items: items.map((p, i) => ({
      peligroId: p?.id ?? '',
      nivelPercibido: i === 0 ? 'medio' : 'alto',
      descripcion: i === 0 ? 'Mezcladora a 2 m' : '',
      controlSugerido: i === 0 ? 'Protectores auditivos' : undefined,
    })),
  });
}

function montar(programa = PROGRAMA) {
  const reloj = relojEn('2026-12-05T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora, undefined, undefined, programa);
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  /** Estado de una actividad según el programa del trabajador. */
  const estado = async (actividadId: string) =>
    (await services.programa.obtener(SESION)).estados.find((e) => e.actividadId === actividadId);
  return { ...memoria, services, estado };
}

async function rechazo(promesa: Promise<unknown>): Promise<AppError> {
  const error = await promesa.then(
    (v) => (esErr(v) ? v.error : null),
    (e: unknown) => e,
  );
  if (!(error instanceof AppError)) throw new Error('se esperaba un AppError');
  return error;
}

describe('identificación de peligros (paso 3)', () => {
  it('catálogo: solo los peligros activos, sin campos internos', async () => {
    const { services } = montar();
    const catalogo = await services.peligros.catalogo();
    expect(catalogo.map((p) => p.id)).not.toContain(INACTIVO?.id);
    expect(catalogo).toContainEqual({ id: RUIDO?.id, categoria: 'Físico', nombre: 'Ruido' });
  });

  it('bloqueado sin aprobar la evaluación (409 evaluacion_pendiente) y bloqueado en el programa', async () => {
    const { services, completarVideo, estado } = montar();
    await completarVideo(TRABAJADOR.id, CURSO.id);
    const error = await rechazo(services.peligros.registrar(SESION, CURSO.id, payload()));
    expect([error.status, error.codigo]).toEqual([409, 'evaluacion_pendiente']);
    expect(await estado(ACT.peligros)).toMatchObject({ estado: 'pendiente', bloqueada: true });
  });

  it('aprobar desbloquea la identificación; el certificado espera a que el programa esté completo', async () => {
    const { services, completarVideo, certificados, estado } = montar();
    await completarVideo(TRABAJADOR.id, CURSO.id);
    const intento = await services.evaluacion.iniciarIntento(SESION, CURSO.id);
    const resultado = await services.evaluacion.enviarRespuestas(SESION, intento.intentoId, respuestasPara(intento, 10));
    expect(resultado).toMatchObject({ aprobado: true, certificadoCodigo: null });
    expect(certificados).toHaveLength(0);
    expect(await estado(ACT.evaluacion)).toMatchObject({ estado: 'completada' });
    expect(await estado(ACT.peligros)).toMatchObject({ estado: 'pendiente', bloqueada: false });
  });

  it('registrar completa la actividad y su asistencia; con todo el programa completo sale el certificado', async () => {
    const { services, aprobarEvaluacion, completarVideo, certificados, identificaciones, estado } = montar();
    await aprobarEvaluacion(TRABAJADOR.id, CURSO.id);

    const registro = await valor(services.peligros.registrar(SESION, CURSO.id, payload()));
    // Faltan los formatos y el video de políticas: aún sin certificado.
    expect(registro.certificadoCodigo).toBeNull();
    expect(registro.identificacion).toMatchObject({
      area: 'Frente 3, torre B',
      actividad: 'Armado de formaleta',
      observaciones: null,
    });
    expect(registro.identificacion.items).toEqual([
      {
        peligroId: RUIDO?.id,
        categoria: 'Físico',
        peligro: 'Ruido',
        descripcion: 'Mezcladora a 2 m',
        nivelPercibido: 'medio',
        controlSugerido: 'Protectores auditivos',
      },
      {
        peligroId: ALTURAS?.id,
        categoria: 'Condiciones de seguridad',
        peligro: 'Trabajo en alturas',
        descripcion: null,
        nivelPercibido: 'alto',
        controlSugerido: null,
      },
    ]);
    expect(await estado(ACT.peligros)).toMatchObject({ estado: 'completada' });
    expect(await estado(ACT.asistenciaPeligros)).toMatchObject({ estado: 'completada' });

    await services.programa.completar(SESION, ACT.formato1);
    await services.programa.completar(SESION, ACT.formato2);
    await completarVideo(TRABAJADOR.id, CURSO_POLITICAS.id);
    const final = await services.programa.obtener(SESION);
    expect(final.progreso.certificado.codigo).toMatch(/^VC-2026-[A-HJ-NP-Z2-9]{8}$/);
    // Snapshot con `requiere_peligros`: el PDF dice "y participó en la identificación de peligros…".
    expect(certificados[0]?.datos.requiere_peligros).toBe(true);

    const duplicado = await rechazo(services.peligros.registrar(SESION, CURSO.id, payload([POSTURAS])));
    expect([duplicado.status, duplicado.codigo]).toEqual([409, 'peligros_registrados']);
    expect(identificaciones).toHaveLength(1);
    expect(certificados).toHaveLength(1);
  });

  it('peligro inactivo → 400; programa sin la actividad → 409 peligros_no_aplica; curso de otra empresa → 404', async () => {
    const { services, aprobarEvaluacion } = montar();
    await aprobarEvaluacion(TRABAJADOR.id, CURSO.id);
    const inactivo = await rechazo(services.peligros.registrar(SESION, CURSO.id, payload([INACTIVO])));
    expect([inactivo.status, inactivo.codigo]).toEqual([400, 'peligro_invalido']);

    const sinPeligros = montar(PROGRAMA_SIN_PELIGROS);
    await sinPeligros.aprobarEvaluacion(TRABAJADOR.id, CURSO.id);
    const noAplica = await rechazo(sinPeligros.services.peligros.registrar(SESION, CURSO.id, payload()));
    expect([noAplica.status, noAplica.codigo]).toEqual([409, 'peligros_no_aplica']);

    const ajena = await rechazo(
      services.peligros.registrar({ ...SESION, empresaId: '99999999-9999-4999-8999-999999999999' }, CURSO.id, payload()),
    );
    expect(ajena.status).toBe(404);
  });

  it('el payload exige al menos un peligro, sin repetidos, y nivel válido', () => {
    const base = { cursoId: CURSO.id, area: 'A', actividad: 'B' };
    expect(IdentificacionPayloadSchema.safeParse({ ...base, items: [] }).success).toBe(false);
    const item = { peligroId: RUIDO?.id, nivelPercibido: 'alto' };
    expect(IdentificacionPayloadSchema.safeParse({ ...base, items: [item, item] }).success).toBe(false);
    expect(IdentificacionPayloadSchema.safeParse({ ...base, items: [{ ...item, nivelPercibido: 'extremo' }] }).success).toBe(false);
    expect(IdentificacionPayloadSchema.safeParse({ ...base, area: '   ', items: [item] }).success).toBe(false);
  });
});
