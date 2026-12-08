import { IdentificacionPayloadSchema, type IntentoActivo, type SesionTrabajador } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createServices } from '../src/aplicacion/index.ts';
import {
  ACT,
  ADMIN,
  CATALOGO,
  CONFIG_PRUEBAS,
  CURSO,
  CURSO_POLITICAS,
  EMPRESA,
  OTRO_TRABAJADOR,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
  respuestasPara,
  versionUnoDe,
  valor,
} from './fakes.ts';

/**
 * Versionado del contenido (0016–0017): quien ya empezó termina con su versión, los nuevos usan la publicada y los
 * certificados emitidos no cambian al publicar otra versión.
 */

const sesionDe = (t: typeof TRABAJADOR): SesionTrabajador => ({
  trabajadorId: t.id,
  empresaId: t.empresaId,
  nombre: t.nombre,
  audiencia: 'trabajador',
});
const EN_CURSO = sesionDe(TRABAJADOR);
const NUEVO = sesionDe(OTRO_TRABAJADOR);

function montar() {
  const reloj = relojEn('2026-12-05T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  return { ...memoria, services };
}

/** Publica una evaluación nueva del curso con los enunciados marcados "(v2)". */
async function publicarEvaluacionV2(m: ReturnType<typeof montar>): Promise<string> {
  const borrador = await m.repos.contenido.borradorEvaluacion(CURSO.id, ADMIN.id);
  m.preguntasDe.set(
    borrador,
    (m.preguntasDe.get(borrador) ?? []).map((p) => ({ ...p, enunciado: `${p.enunciado} (v2)` })),
  );
  expect(await m.repos.contenido.publicarEvaluacion(borrador, ADMIN.id)).toBe(true);
  return borrador;
}

/** Publica un programa nuevo en el que el primer formato se llama distinto. */
async function publicarProgramaV2(m: ReturnType<typeof montar>): Promise<string> {
  const borrador = await m.repos.programas.findPorId(await m.repos.contenido.borradorPrograma(EMPRESA.id, 'trabajador', ADMIN.id));
  if (!borrador) throw new Error('sin borrador');
  const i = m.programas.findIndex((p) => p.id === borrador.id);
  m.programas[i] = {
    ...borrador,
    secciones: borrador.secciones.map((s) => ({
      ...s,
      actividades: s.actividades.map((a) => (borrador.claves[a.id] === ACT.formato1 ? { ...a, titulo: 'Formato 1 (v2)' } : a)),
    })),
  };
  expect(await m.repos.contenido.publicarPrograma(borrador.id, ADMIN.id)).toBe(true);
  return borrador.id;
}

const tituloFormato1 = async (m: ReturnType<typeof montar>, sesion: SesionTrabajador) => {
  const { programa } = await m.services.programa.obtener(sesion);
  return programa.secciones.flatMap((s) => s.actividades).find((a) => a.titulo.startsWith('Formato 1'))?.titulo;
};

describe('versionado de evaluaciones', () => {
  it('el intento en curso conserva su versión; un trabajador nuevo recibe la publicada', async () => {
    const m = montar();
    await m.completarVideo(TRABAJADOR.id, CURSO.id);
    await m.completarVideo(OTRO_TRABAJADOR.id, CURSO.id);
    const enCurso = await m.services.evaluacion.iniciarIntento(EN_CURSO, CURSO.id);

    const v2 = await publicarEvaluacionV2(m);

    // El que ya empezó retoma el mismo intento (v1) y se califica con la v1.
    const retomado = await m.services.evaluacion.iniciarIntento(EN_CURSO, CURSO.id);
    expect(retomado.intentoId).toBe(enCurso.intentoId);
    expect(retomado.preguntas.every((p) => !p.enunciado.endsWith('(v2)'))).toBe(true);
    const resultado = await m.services.evaluacion.enviarRespuestas(EN_CURSO, enCurso.intentoId, respuestasPara(enCurso, 8));
    expect(resultado).toMatchObject({ aprobado: true, puntaje: 8 });
    expect(m.intentos.find((i) => i.id === enCurso.intentoId)?.versionId).toBe(versionUnoDe(CURSO.id));

    // El nuevo ve la v2 y queda asignado a ella.
    const nuevo: IntentoActivo = await m.services.evaluacion.iniciarIntento(NUEVO, CURSO.id);
    expect(nuevo.preguntas.every((p) => p.enunciado.endsWith('(v2)'))).toBe(true);
    expect(m.asignaciones.get(`${OTRO_TRABAJADOR.id}:${CURSO.id}`)).toBe(v2);
    expect(JSON.stringify(nuevo)).not.toMatch(/correcta/i);
  });

  it('publicar archiva la versión anterior: una sola publicada por curso', async () => {
    const m = montar();
    await publicarEvaluacionV2(m);
    const estados = (await m.repos.contenido.listVersionesEvaluacion(CURSO.id)).map((v) => `${v.version}:${v.estado}`);
    expect(estados).toEqual(['2:publicado', '1:archivado']);
    // Un borrador ya publicado no se vuelve a publicar ni se descarta.
    expect(await m.repos.contenido.publicarEvaluacion(versionUnoDe(CURSO.id), ADMIN.id)).toBe(false);
  });
});

describe('versionado de programas', () => {
  it('quien ya entró sigue con su versión; el nuevo entra a la publicada', async () => {
    const m = montar();
    expect(await tituloFormato1(m, EN_CURSO)).toBe('Formato 1');
    await m.services.programa.completar(EN_CURSO, ACT.formato1);

    const v2 = await publicarProgramaV2(m);

    expect(await tituloFormato1(m, EN_CURSO)).toBe('Formato 1');
    const enCurso = await m.services.programa.obtener(EN_CURSO);
    expect(enCurso.estados.find((e) => e.actividadId === ACT.formato1)?.estado).toBe('completada');

    expect(await tituloFormato1(m, NUEVO)).toBe('Formato 1 (v2)');
    expect(m.inscripciones.get(`${OTRO_TRABAJADOR.id}:trabajador`)).toBe(v2);
    // Las actividades de la v2 son otras (ids nuevos), con la misma clave.
    const nuevo = await m.services.programa.obtener(NUEVO);
    const ids = nuevo.programa.secciones.flatMap((s) => s.actividades.map((a) => a.id));
    expect(ids).not.toContain(ACT.formato1);
  });

  it('un certificado emitido no cambia al publicar versiones nuevas', async () => {
    const m = montar();
    await m.aprobarEvaluacion(TRABAJADOR.id, CURSO.id);
    await m.completarVideo(TRABAJADOR.id, CURSO_POLITICAS.id);
    for (const id of [ACT.formato1, ACT.formato2]) await m.services.programa.completar(EN_CURSO, id);
    const identificacion = await valor(
      m.services.peligros.registrar(
        EN_CURSO,
        CURSO.id,
        IdentificacionPayloadSchema.parse({
          cursoId: CURSO.id,
          area: 'Frente 3',
          actividad: 'Formaleta',
          items: [{ peligroId: CATALOGO[0]?.id ?? '', nivelPercibido: 'alto' }],
        }),
      ),
    );
    const codigo = identificacion.certificadoCodigo;
    if (!codigo) throw new Error('no se emitió el certificado');
    const antes = structuredClone(m.certificados.find((c) => c.codigo === codigo));
    const verificadoAntes = await m.services.certificado.verificar(codigo);
    expect(antes?.datos).toMatchObject({ programa_version: 1, evaluacion_version: 1 });

    await publicarEvaluacionV2(m);
    await publicarProgramaV2(m);

    expect(m.certificados.find((c) => c.codigo === codigo)).toEqual(antes);
    expect(await m.services.certificado.verificar(codigo)).toEqual(verificadoAntes);
    expect(verificadoAntes.valido).toBe(true);
    // Su programa sigue mostrando el certificado (está inscrito en la versión con la que lo obtuvo).
    expect((await m.services.programa.obtener(EN_CURSO)).progreso.certificado.codigo).toBe(codigo);
  });
});
