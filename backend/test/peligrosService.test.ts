import { IdentificacionPayloadSchema, type SesionTrabajador } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { AppError } from '../src/lib/errors.ts';
import { createServices } from '../src/services/index.ts';
import { CATALOGO, CONFIG_PRUEBAS, CURSO, TRABAJADOR, crearRepositoriosEnMemoria, relojEn, respuestasPara } from './fakes.ts';

const SESION: SesionTrabajador = { trabajadorId: TRABAJADOR.id, empresaId: TRABAJADOR.empresaId, nombre: TRABAJADOR.nombre };
const CURSO_CON_PELIGROS = { ...CURSO, requierePeligros: true };
const [RUIDO, POSTURAS, ALTURAS, INACTIVO] = CATALOGO;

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

function montar(curso = CURSO_CON_PELIGROS) {
  const reloj = relojEn('2026-12-05T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora, [curso]);
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  return { ...memoria, services };
}

async function rechazo(promesa: Promise<unknown>): Promise<AppError> {
  const error = await promesa.then(
    () => null,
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

  it('bloqueado sin aprobar la evaluación (409 evaluacion_pendiente)', async () => {
    const { services, completarVideo } = montar();
    await completarVideo(TRABAJADOR.id, CURSO.id);
    const error = await rechazo(services.peligros.registrar(SESION, CURSO.id, payload()));
    expect([error.status, error.code]).toEqual([409, 'evaluacion_pendiente']);
    expect((await services.evaluacion.estado(SESION, CURSO.id)).peligros).toBe('bloqueada');
  });

  it('con requiere_peligros, aprobar NO emite el certificado: queda pendiente del paso 3', async () => {
    const { services, completarVideo, certificados } = montar();
    await completarVideo(TRABAJADOR.id, CURSO.id);
    const intento = await services.evaluacion.iniciarIntento(SESION, CURSO.id);
    const resultado = await services.evaluacion.enviarRespuestas(SESION, intento.intentoId, respuestasPara(intento, 10));
    expect(resultado).toMatchObject({ aprobado: true, certificadoCodigo: null, peligrosPendiente: true });
    expect(certificados).toHaveLength(0);
    expect(await services.evaluacion.estado(SESION, CURSO.id)).toMatchObject({
      evaluacion: 'aprobada',
      peligros: 'disponible',
      certificado: 'bloqueado',
      certificadoCodigo: null,
    });
  });

  it('al registrar la identificación se emite el certificado con el texto de peligros; un segundo envío → 409', async () => {
    const { services, aprobarEvaluacion, certificados, identificaciones } = montar();
    await aprobarEvaluacion(TRABAJADOR.id, CURSO.id);

    const registro = await services.peligros.registrar(SESION, CURSO.id, payload());
    expect(registro.certificadoCodigo).toMatch(/^VC-2026-[A-HJ-NP-Z2-9]{8}$/);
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
    // Snapshot con `requiere_peligros`: el PDF dice "y participó en la identificación de peligros…".
    expect(certificados[0]?.datos.requiere_peligros).toBe(true);
    expect(await services.evaluacion.estado(SESION, CURSO.id)).toMatchObject({
      peligros: 'completada',
      certificado: 'disponible',
      certificadoCodigo: registro.certificadoCodigo,
    });

    const duplicado = await rechazo(services.peligros.registrar(SESION, CURSO.id, payload([POSTURAS])));
    expect([duplicado.status, duplicado.code]).toEqual([409, 'peligros_registrados']);
    expect(identificaciones).toHaveLength(1);
    expect(certificados).toHaveLength(1);
  });

  it('peligro inactivo → 400; curso sin el paso 3 → 409 peligros_no_aplica; curso de otra empresa → 404', async () => {
    const { services, aprobarEvaluacion } = montar();
    await aprobarEvaluacion(TRABAJADOR.id, CURSO.id);
    const inactivo = await rechazo(services.peligros.registrar(SESION, CURSO.id, payload([INACTIVO])));
    expect([inactivo.status, inactivo.code]).toEqual([400, 'peligro_invalido']);

    const sinPaso3 = montar(CURSO);
    await sinPaso3.aprobarEvaluacion(TRABAJADOR.id, CURSO.id);
    const noAplica = await rechazo(sinPaso3.services.peligros.registrar(SESION, CURSO.id, payload()));
    expect([noAplica.status, noAplica.code]).toEqual([409, 'peligros_no_aplica']);
    expect((await sinPaso3.services.evaluacion.estado(SESION, CURSO.id)).peligros).toBe('no_aplica');

    const ajena = await rechazo(services.peligros.registrar({ ...SESION, empresaId: '99999999-9999-4999-8999-999999999999' }, CURSO.id, payload()));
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
