import { PreguntaPayloadSchema, erroresVersion, type PreguntaPayload, type SesionTrabajador } from '@volador/shared';
import { REGLAS_CONTENIDO } from '@volador/shared/reglas';
import { describe, expect, it } from 'vitest';
import { AppError } from '../src/dominio/errores.ts';
import type { AdminSesionActiva } from '../src/puertos/admin.ts';
import { createServices } from '../src/aplicacion/index.ts';
import {
  ADMIN,
  ADMIN_OTRA_EMPRESA,
  CODIGO,
  CONFIG_PRUEBAS,
  CURSO,
  EMPRESA,
  OTRA_EMPRESA,
  OTRO_TRABAJADOR,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
  esErr,
} from './fakes.ts';

const adminDe = (rol: 'sst' | 'consulta', cuenta = ADMIN): AdminSesionActiva => ({
  adminId: cuenta.id,
  email: cuenta.email,
  nombre: cuenta.nombre,
  empresaId: cuenta.empresaId,
  empresaNombre: cuenta.empresaId === EMPRESA.id ? EMPRESA.nombre : OTRA_EMPRESA.nombre,
  codigoEmpresa: cuenta.empresaId === EMPRESA.id ? CODIGO : OTRA_EMPRESA.codigo,
  rol,
});
const SST = adminDe('sst');
const CONSULTA = adminDe('consulta');

const sesionDe = (t: typeof TRABAJADOR): SesionTrabajador => ({
  trabajadorId: t.id,
  empresaId: t.empresaId,
  nombre: t.nombre,
  audiencia: 'trabajador',
});

function montar() {
  const reloj = relojEn('2026-12-05T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  return { memoria, services, contenido: services.contenido };
}

async function codigoDeError(promesa: Promise<unknown>): Promise<string> {
  const error = await promesa.then(
    (v) => (esErr(v) ? v.error : null),
    (e: unknown) => e,
  );
  if (!(error instanceof AppError)) throw new Error('se esperaba un AppError');
  return `${error.status} ${error.codigo}`;
}

const pregunta = (cambios: Partial<PreguntaPayload> = {}): PreguntaPayload =>
  PreguntaPayloadSchema.parse({
    tipo: 'unica',
    enunciado: '¿Qué EPP es obligatorio en el frente?',
    califica: true,
    puntos: 1,
    opciones: [
      { texto: 'Casco', esCorrecta: true },
      { texto: 'Gorra', esCorrecta: false },
    ],
    ...cambios,
  });

describe('validaciones de preguntas (shared)', () => {
  const errores = (p: unknown) => {
    const r = PreguntaPayloadSchema.safeParse(p);
    return r.success ? [] : r.error.issues.map((i) => i.message);
  };
  const base = { tipo: 'unica', enunciado: 'Pregunta', califica: true, puntos: 1 };

  it('una pregunta calificable exige al menos una clave', () => {
    expect(
      errores({
        ...base,
        opciones: [
          { texto: 'a', esCorrecta: false },
          { texto: 'b', esCorrecta: false },
        ],
      }),
    ).toContain('Marca al menos una opción correcta (la clave).');
  });

  it('única con dos correctas, múltiple N sin suficientes y grupos sin grupo', () => {
    expect(
      errores({
        ...base,
        opciones: [
          { texto: 'a', esCorrecta: true },
          { texto: 'b', esCorrecta: true },
        ],
      }),
    ).toContain('Selección única: marca solo una correcta.');
    expect(
      errores({
        ...base,
        tipo: 'multiple_n',
        seleccionar: 2,
        opciones: [
          { texto: 'a', esCorrecta: true },
          { texto: 'b', esCorrecta: false },
        ],
      }),
    ).toContain('Marca al menos 2 opciones correctas.');
    expect(
      errores({
        ...base,
        tipo: 'grupos',
        grupos: [
          { id: 'a', titulo: 'A', seleccionar: 1 },
          { id: 'b', titulo: 'B', seleccionar: 1 },
        ],
        opciones: [
          { texto: 'x', esCorrecta: true, grupo: 'a' },
          { texto: 'y', esCorrecta: true },
        ],
      }),
    ).toContain('Cada opción debe pertenecer a un grupo.');
  });

  it('la abierta no califica ni lleva opciones; una pregunta sin calificar no necesita clave', () => {
    expect(errores({ ...base, tipo: 'abierta', califica: false, opciones: [] })).toEqual([]);
    expect(errores({ ...base, tipo: 'abierta', califica: true, opciones: [] })).toContain(
      'Una pregunta abierta no se califica: la revisa el responsable SST.',
    );
    expect(
      errores({
        ...base,
        califica: false,
        opciones: [
          { texto: 'a', esCorrecta: false },
          { texto: 'b', esCorrecta: false },
        ],
      }),
    ).toEqual([]);
  });

  it('la versión exige puntaje total > 0, preguntas suficientes y nota mínima alcanzable', () => {
    const config = { preguntasPorIntento: 2, notaMinima: 3, modoNota: 'puntaje', maxIntentos: 3, ordenFijo: false } as const;
    const abierta = PreguntaPayloadSchema.parse({ ...base, tipo: 'abierta', califica: false, opciones: [] });
    expect(erroresVersion(config, [abierta])).toEqual(
      expect.arrayContaining([
        'Cada intento muestra 2 preguntas, pero hay 1.',
        'El puntaje total debe ser mayor que 0: marca al menos una pregunta que califique.',
      ]),
    );
    // Al azar, en el peor caso salen las dos de 1 punto: no alcanza 3.
    const preguntas = [pregunta({ puntos: 1 }), pregunta({ enunciado: 'Otra', puntos: 1 }), pregunta({ enunciado: 'Tercera', puntos: 5 })];
    expect(erroresVersion(config, preguntas)).toEqual(['La nota mínima (3) no se alcanza: un intento puede sumar solo 2 puntos.']);
    expect(erroresVersion({ ...config, modoNota: 'aciertos', notaMinima: 2 }, preguntas)).toEqual([]);
  });
});

describe('gestor de evaluaciones', () => {
  it('el rol consulta solo ve: no crea borradores ni edita (403 solo_lectura)', async () => {
    const { contenido } = montar();
    const lista = await contenido.listarEvaluaciones(CONSULTA);
    expect(lista.editable).toBe(false);
    expect(lista.evaluaciones.find((e) => e.cursoId === CURSO.id)?.publicada).toMatchObject({ version: 1, preguntas: 12 });
    expect(await codigoDeError(contenido.crearBorrador(CONSULTA, CURSO.id))).toBe('403 solo_lectura');
    expect(await codigoDeError(contenido.agregarPregunta(CONSULTA, CURSO.id, pregunta()))).toBe('403 solo_lectura');
    expect(await codigoDeError(contenido.publicar(CONSULTA, CURSO.id))).toBe('403 solo_lectura');
  });

  it('el rol consulta ve las preguntas sin las claves; el rol sst las ve', async () => {
    const { contenido } = montar();
    const claves = (d: Awaited<ReturnType<typeof contenido.evaluacion>>) =>
      (d.publicada?.preguntas ?? []).flatMap((p) => p.opciones).filter((o) => o.esCorrecta).length;
    const deConsulta = await contenido.evaluacion(CONSULTA, CURSO.id);
    expect(deConsulta.publicada?.preguntas).toHaveLength(12);
    expect(claves(deConsulta)).toBe(0);
    expect(claves(await contenido.evaluacion(SST, CURSO.id))).toBeGreaterThan(0);
  });

  it('una versión admite hasta REGLAS_CONTENIDO.maxPreguntas preguntas; los grupos tienen límites (zod)', async () => {
    const { contenido, memoria } = montar();
    const { borrador } = await contenido.crearBorrador(SST, CURSO.id);
    const primera = memoria.preguntasDe.get(borrador?.id ?? '')?.[0];
    if (!borrador || !primera) throw new Error('sin borrador');
    memoria.preguntasDe.set(
      borrador.id,
      Array.from({ length: REGLAS_CONTENIDO.maxPreguntas }, (_, i) => ({ ...primera, id: crypto.randomUUID(), orden: i + 1 })),
    );
    expect(await codigoDeError(contenido.agregarPregunta(SST, CURSO.id, pregunta()))).toBe('409 demasiadas_preguntas');

    const grupos = (titulo: string, seleccionar: number) =>
      PreguntaPayloadSchema.safeParse({ ...pregunta(), tipo: 'grupos', grupos: [{ id: 'g1', titulo, seleccionar }] }).success;
    expect(grupos('x'.repeat(REGLAS_CONTENIDO.maxTextoOpcion + 1), 1)).toBe(false);
    expect(grupos('Grupo', REGLAS_CONTENIDO.maxOpciones + 1)).toBe(false);
  });

  it('otra empresa no ve el curso (404)', async () => {
    const { contenido } = montar();
    expect(await codigoDeError(contenido.evaluacion(adminDe('sst', ADMIN_OTRA_EMPRESA), CURSO.id))).toBe('404 curso_no_encontrado');
  });

  it('editar exige un borrador; el borrador copia la publicada y queda auditado', async () => {
    const { contenido, memoria } = montar();
    expect(await codigoDeError(contenido.agregarPregunta(SST, CURSO.id, pregunta()))).toBe('409 sin_borrador');
    const detalle = await contenido.crearBorrador(SST, CURSO.id);
    expect(detalle.borrador).toMatchObject({ version: 2, estado: 'borrador' });
    expect(detalle.borrador?.preguntas).toHaveLength(12);
    expect(detalle.publicada?.version).toBe(1);
    // Idempotente: no crea otro.
    expect((await contenido.crearBorrador(SST, CURSO.id)).borrador?.id).toBe(detalle.borrador?.id);
    expect(memoria.auditoria.filter((a) => a.accion === 'contenido_evaluacion_borrador')).toHaveLength(1);
  });

  it('agregar, editar, mover y quitar preguntas guarda el antes y el después', async () => {
    const { contenido, memoria } = montar();
    await contenido.crearBorrador(SST, CURSO.id);
    const conNueva = await contenido.agregarPregunta(SST, CURSO.id, pregunta());
    const nueva = conNueva.borrador?.preguntas.at(-1);
    expect(nueva).toMatchObject({ orden: 13, enunciado: '¿Qué EPP es obligatorio en el frente?' });
    if (!nueva) throw new Error('sin pregunta');

    const editada = await contenido.editarPregunta(SST, CURSO.id, nueva.id, pregunta({ puntos: 5 }));
    expect(editada.borrador?.preguntas.at(-1)?.puntos).toBe(5);
    const edicion = memoria.auditoria.find((a) => a.accion === 'contenido_pregunta_editar');
    expect(String(edicion?.detalle['antes'])).toContain('"puntos":1');
    expect(String(edicion?.detalle['despues'])).toContain('"puntos":5');

    const movida = await contenido.moverPregunta(SST, CURSO.id, nueva.id, 'subir');
    expect(movida.borrador?.preguntas.at(-2)?.id).toBe(nueva.id);

    const sin = await contenido.quitarPregunta(SST, CURSO.id, nueva.id);
    expect(sin.borrador?.preguntas).toHaveLength(12);
    // Una pregunta de la versión publicada no se toca desde el borrador.
    const dePublicada = memoria.preguntasDe.get(sin.publicada?.id ?? '')?.[0]?.id ?? '';
    expect(await codigoDeError(contenido.quitarPregunta(SST, CURSO.id, dePublicada))).toBe('404 pregunta_no_encontrada');
  });

  it('si otro admin publica en medio, la edición no cae sobre la versión publicada (409 version_cambio, 0023)', async () => {
    type Op = 'agregar' | 'editar' | 'mover' | 'quitar';
    const carrera = async (op: Op) => {
      const { contenido, memoria } = montar();
      const { borrador } = await contenido.crearBorrador(SST, CURSO.id);
      const primera = borrador?.preguntas[0];
      if (!borrador || !primera) throw new Error('sin borrador');
      const repo = memoria.repos.contenido;
      // El servicio ya comprobó el borrador cuando otra pestaña lo publica, justo antes de escribir.
      const publicarAntes = async () => {
        await repo.publicarEvaluacion(borrador.id, SST.adminId);
      };
      const { crearPregunta, reemplazarPregunta, ordenarPreguntas, eliminarPregunta } = repo;
      repo.crearPregunta = async (...a) => (await publicarAntes(), crearPregunta(...a));
      repo.reemplazarPregunta = async (...a) => (await publicarAntes(), reemplazarPregunta(...a));
      repo.ordenarPreguntas = async (...a) => (await publicarAntes(), ordenarPreguntas(...a));
      repo.eliminarPregunta = async (...a) => (await publicarAntes(), eliminarPregunta(...a));
      const antes = JSON.stringify(memoria.preguntasDe.get(borrador.id));
      const accion = {
        agregar: () => contenido.agregarPregunta(SST, CURSO.id, pregunta()),
        editar: () => contenido.editarPregunta(SST, CURSO.id, primera.id, pregunta({ puntos: 9 })),
        mover: () => contenido.moverPregunta(SST, CURSO.id, primera.id, 'bajar'),
        quitar: () => contenido.quitarPregunta(SST, CURSO.id, primera.id),
      }[op];
      const codigo = await codigoDeError(accion());
      // La versión publicada en medio quedó como estaba y no hay auditoría de una edición que no ocurrió.
      const intacta = JSON.stringify(memoria.preguntasDe.get(borrador.id)) === antes;
      const auditada = memoria.auditoria.some((a) => a.accion.startsWith('contenido_pregunta_'));
      return { codigo, intacta, auditada };
    };
    for (const op of ['agregar', 'editar', 'mover', 'quitar'] as const) {
      expect(await carrera(op)).toEqual({ codigo: '409 version_cambio', intacta: true, auditada: false });
    }
  });

  it('la vista previa no expone claves', async () => {
    const { contenido } = montar();
    await contenido.crearBorrador(SST, CURSO.id);
    const vista = await contenido.vistaPrevia(CONSULTA, CURSO.id);
    expect(vista.preguntas).toHaveLength(12);
    expect(JSON.stringify(vista)).not.toMatch(/correcta|grupo"/i);
  });

  it('publicar: resumen de cambios, errores bloquean y un trabajador nuevo ve la versión nueva (uno en curso no)', async () => {
    const { contenido, services, memoria } = montar();
    // El trabajador 1 ya empezó con la v1.
    await memoria.completarVideo(TRABAJADOR.id, CURSO.id);
    await memoria.completarVideo(OTRO_TRABAJADOR.id, CURSO.id);
    await services.evaluacion.iniciarIntento(sesionDe(TRABAJADOR), CURSO.id);

    const borrador = await contenido.crearBorrador(SST, CURSO.id);
    const primera = borrador.borrador?.preguntas[0];
    if (!primera) throw new Error('sin preguntas');
    await contenido.editarPregunta(SST, CURSO.id, primera.id, { ...pregunta(), enunciado: 'Pregunta 1 corregida' });
    await contenido.configurar(SST, CURSO.id, {
      preguntasPorIntento: 12,
      notaMinima: 20,
      modoNota: 'puntaje',
      maxIntentos: 2,
      ordenFijo: true,
    });

    const conError = await contenido.resumen(SST, CURSO.id);
    expect(conError.errores).toEqual(['La nota mínima (20) no se alcanza: un intento puede sumar solo 12 puntos.']);
    expect(await codigoDeError(contenido.publicar(SST, CURSO.id))).toBe('409 borrador_invalido');

    await contenido.configurar(SST, CURSO.id, {
      preguntasPorIntento: 12,
      notaMinima: 10,
      modoNota: 'puntaje',
      maxIntentos: 2,
      ordenFijo: true,
    });
    const resumen = await contenido.resumen(SST, CURSO.id);
    expect(resumen).toMatchObject({
      version: 2,
      reemplaza: 1,
      agregadas: ['Pregunta 1 corregida'],
      quitadas: ['Pregunta 1'],
      errores: [],
    });
    expect(resumen.configuracion).toEqual([
      'Preguntas por intento: 10 → 12',
      'Nota mínima: 8 → 10',
      'Intentos: 3 → 2',
      'Orden: aleatorio → fijo',
    ]);

    const publicado = await contenido.publicar(SST, CURSO.id);
    expect(publicado.publicada?.version).toBe(2);
    expect(publicado.borrador).toBeNull();
    expect(publicado.versiones.map((v) => `${v.version}:${v.estado}`)).toEqual(['2:publicado', '1:archivado']);
    expect(memoria.auditoria.at(-1)).toMatchObject({ accion: 'contenido_evaluacion_publicar', detalle: { version: 2, reemplaza: 1 } });

    const nuevo = await services.evaluacion.iniciarIntento(sesionDe(OTRO_TRABAJADOR), CURSO.id);
    expect(nuevo.preguntas[0]?.enunciado).toBe('Pregunta 1 corregida');
    expect(nuevo.maxIntentos).toBe(2);
    const enCurso = await services.evaluacion.iniciarIntento(sesionDe(TRABAJADOR), CURSO.id);
    expect(enCurso.preguntas.map((p) => p.enunciado)).not.toContain('Pregunta 1 corregida');
    expect(enCurso.maxIntentos).toBe(3);
  });

  it('descartar el borrador deja la publicada intacta', async () => {
    const { contenido } = montar();
    await contenido.crearBorrador(SST, CURSO.id);
    const descartado = await contenido.descartar(SST, CURSO.id);
    expect(descartado.borrador).toBeNull();
    expect(descartado.publicada?.version).toBe(1);
    expect(await codigoDeError(contenido.descartar(SST, CURSO.id))).toBe('409 sin_borrador');
  });
});
