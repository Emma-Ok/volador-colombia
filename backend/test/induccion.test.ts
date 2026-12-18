import { CERTIFICADO_INDUCCION, IdentificacionPayloadSchema, type SesionTrabajador } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createServices } from '../src/aplicacion/index.ts';
import { AppError } from '../src/dominio/errores.ts';
import { sha256Hex } from '../src/lib/crypto.ts';
import type { AdminSesionActiva } from '../src/puertos/admin.ts';
import {
  ADMIN,
  CATALOGO,
  CODIGO,
  CONFIG_PRUEBAS,
  CONTRATISTA,
  CURSO,
  CURSO_INDUCCION,
  CURSO_POLITICAS,
  CURSO_VISITANTES,
  EMPRESA,
  OTRO_TRABAJADOR,
  PROGRAMA_INDUCCION,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
  valor,
} from './fakes.ts';

/** Programa «Inducción de trabajadores y contratistas» (0040): su recorrido, su certificado IND- y su asignación. */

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
/** La sesión del recorrido de inducción: la persona es la misma, la audiencia del programa es `induccion`. */
const enInduccion = (t: typeof TRABAJADOR): SesionTrabajador => ({
  trabajadorId: t.id,
  empresaId: t.empresaId,
  nombre: t.nombre,
  audiencia: 'induccion',
});
const CURSOS = [CURSO, CURSO_POLITICAS, CURSO_VISITANTES, CURSO_INDUCCION];
const PELIGROS = IdentificacionPayloadSchema.parse({
  cursoId: CURSO_INDUCCION.id,
  area: 'Frente 1',
  actividad: 'Excavación',
  items: [{ peligroId: CATALOGO[0]?.id, nivelPercibido: 'alto' }],
});

function montar(preguntas?: Parameters<typeof crearRepositoriosEnMemoria>[2]) {
  const reloj = relojEn('2026-12-18T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora, CURSOS, preguntas, undefined, undefined, PROGRAMA_INDUCCION);
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  /** Completa los tres pasos: video, evaluación aprobada e identificación de peligros. */
  async function completar(t: typeof TRABAJADOR) {
    await memoria.aprobarEvaluacion(t.id, CURSO_INDUCCION.id);
    await valor(services.peligros.registrar(enInduccion(t), CURSO_INDUCCION.id, PELIGROS));
    return services.programa.obtener(enInduccion(t));
  }
  return { ...memoria, services, editor: services.contenidoProgramas, completar };
}

async function codigoDeError(promesa: Promise<unknown>): Promise<string> {
  const error = await promesa.then(
    () => null,
    (e: unknown) => e,
  );
  if (!(error instanceof AppError)) throw new Error('se esperaba un AppError');
  return `${error.status} ${error.codigo}`;
}

describe('publicar el programa de inducción', () => {
  it('con la evaluación sin preguntas no se publica, y el mensaje lo dice', async () => {
    const m = montar([]);
    await m.editor.crearBorrador(SST, 'induccion');
    const resumen = await m.editor.resumen(SST, 'induccion');
    expect(resumen.errores.join(' ')).toContain('no tiene preguntas');
    expect(await codigoDeError(m.editor.publicar(SST, 'induccion'))).toBe('409 borrador_invalido');
  });

  it('con preguntas y el catálogo de peligros, sí se publica', async () => {
    const m = montar();
    await m.editor.crearBorrador(SST, 'induccion');
    expect((await m.editor.resumen(SST, 'induccion')).errores).toEqual([]);
    expect((await m.editor.publicar(SST, 'induccion')).publicada?.version).toBe(2);
  });
});

describe('certificado IND-', () => {
  it('no se emite sin los tres pasos; con ellos sale IND-0001 y pasa por la verificación pública', async () => {
    const m = montar();
    const t = enInduccion(TRABAJADOR);
    // Video completo y evaluación aprobada, pero sin la identificación de peligros.
    await m.aprobarEvaluacion(TRABAJADOR.id, CURSO_INDUCCION.id);
    expect((await m.services.programa.obtener(t)).progreso.certificado).toEqual({ disponible: false, codigo: null });
    expect(m.certificados).toHaveLength(0);

    const completo = await m.completar(TRABAJADOR);
    expect(completo.progreso.certificado).toEqual({ disponible: true, codigo: 'IND-0001' });
    const publico = await m.services.certificado.verificar('IND-0001');
    expect(publico).toMatchObject({ codigo: 'IND-0001', valido: true, nombre: TRABAJADOR.nombre, venceEl: '2027-12-17' });
    expect(m.certificados[0]?.datos).toMatchObject({
      clase: CERTIFICADO_INDUCCION.clase,
      intensidad_horas: 1,
      cedula: TRABAJADOR.cedula,
      cargo: TRABAJADOR.cargo,
    });
  });

  it('sin el video completo la evaluación no se abre: no hay camino al certificado', async () => {
    const m = montar();
    expect(await codigoDeError(m.services.evaluacion.iniciarIntento(enInduccion(TRABAJADOR), CURSO_INDUCCION.id))).toBe(
      '409 video_pendiente',
    );
  });

  it('el consecutivo es correlativo para trabajadores y contratistas, y repetir no gasta números', async () => {
    const m = montar();
    await m.completar(TRABAJADOR);
    // Volver a pedir el programa (reintentos) no emite otro ni gasta un número.
    await m.services.programa.obtener(enInduccion(TRABAJADOR));
    await m.services.programa.obtener(enInduccion(TRABAJADOR));
    await m.completar(CONTRATISTA);
    await m.completar(OTRO_TRABAJADOR);
    expect(m.certificados.map((c) => c.codigo)).toEqual(['IND-0001', 'IND-0002', 'IND-0003']);
  });

  it('un certificado emitido no cambia al editar la intensidad ni las firmas', async () => {
    const m = montar();
    await m.completar(TRABAJADOR);
    const antes = JSON.stringify(m.certificados[0]);
    const hash = m.certificados[0]?.datos.hash_sha256;
    expect(hash).toBe(await sha256Hex(JSON.stringify({ ...m.certificados[0]?.datos, hash_sha256: undefined })));

    const programa = m.programas.find((p) => p.audiencia === 'induccion');
    if (!programa) throw new Error('sin programa');
    m.programas[m.programas.indexOf(programa)] = { ...programa, intensidadHoras: 8 };
    // También cambia quién firma: el PDF y el snapshot ya emitidos no se enteran.
    const firmas = { responsableSst: EMPRESA.responsableSst, representanteLegal: EMPRESA.representanteLegal };
    Object.assign(EMPRESA, { responsableSst: 'Otra Persona', representanteLegal: 'Otro Representante' });
    try {
      await m.services.certificado.pdfDelDueno(enInduccion(TRABAJADOR), 'IND-0001');
    } finally {
      Object.assign(EMPRESA, firmas);
    }
    expect(JSON.stringify(m.certificados[0])).toBe(
      antes.replace('"pdfPath":null', `"pdfPath":${JSON.stringify(m.certificados[0]?.pdfPath ?? null)}`),
    );
    expect(m.certificados[0]?.datos.intensidad_horas).toBe(1);

    // Una nueva persona recibe la intensidad vigente de la versión.
    await m.completar(OTRO_TRABAJADOR);
    expect(m.certificados[1]?.datos.intensidad_horas).toBe(8);
  });
});

describe('asignar a activos', () => {
  it('inscribe a los vigentes, excluye retirados y de prueba, y es idempotente', async () => {
    const m = montar();
    const retirado = OTRO_TRABAJADOR;
    await m.situaciones.repo.retirar(retirado.id, EMPRESA.id, { fecha: '2026-12-01', motivo: 'Fin de contrato', adminId: ADMIN.id });
    await m.situaciones.repo.marcarPrueba(CONTRATISTA.id, EMPRESA.id, true);

    const primera = await m.editor.asignarAActivos(SST, 'induccion');
    expect(primera).toMatchObject({ programaId: PROGRAMA_INDUCCION.id, asignadas: 1 });
    expect(
      m.inscripciones.has(`${TRABAJADOR.id}:induccion`) ||
        [...m.inscripciones.keys()].some((k) => k.startsWith(`${TRABAJADOR.id}:induccion`)),
    ).toBe(true);
    expect([...m.inscripciones.keys()].filter((k) => k.includes(':induccion'))).toHaveLength(1);
    expect((await m.editor.asignarAActivos(SST, 'induccion')).asignadas).toBe(0);
    expect(m.auditoria.filter((a) => a.accion === 'asignar_programa_masivo').map((a) => a.detalle['despues'])).toEqual([
      '{"asignadas":1}',
      '{"asignadas":0}',
    ]);
  });

  it('consulta recibe 403 y no deja fila de auditoría ni inscripciones; otra audiencia no se asigna', async () => {
    const m = montar();
    expect(await codigoDeError(m.editor.asignarAActivos(CONSULTA, 'induccion'))).toBe('403 solo_lectura');
    expect(m.auditoria.filter((a) => a.accion === 'asignar_programa_masivo')).toEqual([]);
    expect([...m.inscripciones.keys()].some((k) => k.includes(':induccion'))).toBe(false);
    expect(await codigoDeError(m.editor.asignarAActivos(SST, 'trabajador'))).toBe('400 audiencia_sin_asignacion');
  });
});

describe('no regresión del programa de trabajadores y sus certificados', () => {
  it('el certificado del programa v3 no cambia al correr toda la inducción nueva', async () => {
    const m = montar();
    const ses = { ...enInduccion(TRABAJADOR), audiencia: 'trabajador' as const };
    await m.aprobarEvaluacion(TRABAJADOR.id, CURSO.id);
    await m.services.programa.obtener(ses);
    const previos = m.certificados.map((c) => ({ codigo: c.codigo, programaId: c.programaId, datos: c.datos }));
    const huella = await sha256Hex(JSON.stringify(previos));

    await m.editor.asignarAActivos(SST, 'induccion');
    await m.completar(TRABAJADOR);
    await m.editor.crearBorrador(SST, 'induccion');
    await m.editor.publicar(SST, 'induccion');

    const intactos = m.certificados.filter((c) => c.programaId !== PROGRAMA_INDUCCION.id && c.programaId !== null);
    expect(intactos.map((c) => ({ codigo: c.codigo, programaId: c.programaId, datos: c.datos }))).toEqual(previos);
    expect(await sha256Hex(JSON.stringify(intactos.map((c) => ({ codigo: c.codigo, programaId: c.programaId, datos: c.datos }))))).toBe(
      huella,
    );
    expect(m.programas.filter((p) => p.audiencia === 'trabajador' && p.estado === 'publicado')).toHaveLength(1);
  });
});
