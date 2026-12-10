import { readFileSync } from 'node:fs';
import type { IntentoActivo, SesionTrabajador } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createServices } from '../src/aplicacion/index.ts';
import type { PreguntaConOpciones } from '../src/puertos/evaluacion.ts';
import type { ProgramaEmpresa } from '../src/puertos/programa.ts';
import {
  CONFIG_PRUEBAS,
  CONTRATISTA,
  CURSO,
  CURSO_POLITICAS,
  CURSO_VISITANTES,
  EMPRESA,
  PROGRAMA_CONTRATISTAS,
  PROGRAMA_MODULOS,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
  uuid,
  type CursoPrueba,
} from './fakes.ts';

/**
 * Capacitación "Prevención de enfermedades transmitidas por vectores" (migración 0026): la migración crea una
 * versión nueva de los DOS programas con el módulo al final, y la evaluación de 10 preguntas de 10 puntos aprueba
 * con 80 (8/10 aprueba, 7/10 no). Las preguntas y la configuración se leen de la propia migración.
 */

const MIGRACION = readFileSync(new URL('../../supabase/migrations/0026_capacitacion_etv.sql', import.meta.url), 'utf8');
const SEED = readFileSync(new URL('../../supabase/seed.sql', import.meta.url), 'utf8');

interface PreguntaMigracion {
  readonly orden: number;
  readonly puntos: number;
  readonly enunciado: string;
  readonly opciones: readonly { readonly texto: string; readonly correcta: boolean }[];
}

function preguntasDeMigracion(): PreguntaMigracion[] {
  const json = /\$etv\$([\s\S]*?)\$etv\$/.exec(MIGRACION)?.[1];
  if (!json) throw new Error('sin $etv$ en la migración');
  return JSON.parse(json) as PreguntaMigracion[];
}

function constante(nombre: string): string {
  const valor = new RegExp(`${nombre}\\s+constant\\s+\\w+\\s*:=\\s*'?([^';]+)'?;`).exec(MIGRACION)?.[1];
  if (!valor) throw new Error(`sin ${nombre} en la migración`);
  return valor;
}

const PREGUNTAS_ETV = preguntasDeMigracion();
const TITULO = constante('c_titulo');

/**
 * El curso y la evaluación tal como los deja la migración (versión 1 publicada). El id cambia en los primeros 24
 * caracteres: `versionUnoDe` arma el id de la versión con ellos, y con el prefijo de los demás cursos de prueba
 * compartiría versión (y nota mínima) con `CURSO`.
 */
const CURSO_ETV: CursoPrueba = {
  ...CURSO,
  id: '33333333-3333-4333-8e7a-000000000001',
  titulo: TITULO,
  subtitulo: 'Proyecto Cobrasco',
  streamId: constante('c_stream_uid'),
  duracionSeg: Number(constante('c_duracion')),
  preguntasPorIntento: Number(constante('c_por_intento')),
  notaMinima: Number(constante('c_nota_minima')),
  maxIntentos: Number(constante('c_intentos')),
  modoNota: 'puntaje',
  ordenFijo: true,
  requierePeligros: false,
};

/** Preguntas del repositorio: id `uuid(800 + orden)`, opciones `uuid(800 + orden, n)`. */
const PREGUNTAS_REPO: PreguntaConOpciones[] = PREGUNTAS_ETV.map((p) => ({
  id: uuid(800 + p.orden),
  enunciado: p.enunciado,
  tipo: 'unica',
  califica: true,
  puntos: p.puntos,
  opciones: p.opciones.map((o, i) => ({ id: uuid(800 + p.orden, i + 1), texto: o.texto, esCorrecta: o.correcta })),
}));
const CORRECTA = new Map(PREGUNTAS_REPO.map((p) => [p.id, p.opciones.find((o) => o.esCorrecta)?.id ?? '']));
const INCORRECTA = new Map(PREGUNTAS_REPO.map((p) => [p.id, p.opciones.find((o) => !o.esCorrecta)?.id ?? '']));

const ID_TRABAJADOR = 'dddddddd-0000-4000-8000-0000000000e7';
const ID_CONTRATISTA = 'eeeeeeee-0000-4000-8000-0000000000e7';
const SECCION_CAPACITACIONES = 'eeeeeeee-0000-4000-8000-0000000000e8';

const moduloEtv = (id: string, seccionId: string, orden: number) => ({
  id,
  seccionId,
  codigo: null,
  titulo: TITULO,
  descripcion: constante('c_descripcion'),
  orden,
  obligatoria: true,
  dependeDe: null,
  tipo: 'modulo' as const,
  cursoId: CURSO_ETV.id,
  config: { evaluacion: true, peligros: false },
});

/**
 * Versión 2 de cada programa como la deja la migración: trabajadores → al final de su última sección ("Módulos",
 * que ya tiene módulos); contratistas → sección nueva "Capacitaciones" después de "Documentos".
 */
function conEtv(programa: ProgramaEmpresa): ProgramaEmpresa {
  const ultima = programa.secciones.at(-1);
  if (!ultima) throw new Error('programa sin secciones');
  const base = { ...programa, version: 2 };
  if (ultima.actividades.some((a) => a.tipo === 'modulo')) {
    const secciones = programa.secciones.map((s) =>
      s.id === ultima.id ? { ...s, actividades: [...s.actividades, moduloEtv(ID_TRABAJADOR, s.id, s.actividades.length + 1)] } : s,
    );
    return { ...base, secciones };
  }
  const nueva = {
    id: SECCION_CAPACITACIONES,
    nombre: 'Capacitaciones',
    descripcion: null,
    orden: ultima.orden + 1,
    actividades: [moduloEtv(ID_CONTRATISTA, SECCION_CAPACITACIONES, 1)],
  };
  return { ...base, secciones: [...programa.secciones, nueva] };
}

const SESIONES = {
  trabajador: { trabajadorId: TRABAJADOR.id, empresaId: EMPRESA.id, nombre: TRABAJADOR.nombre, audiencia: 'trabajador' },
  contratista: { trabajadorId: CONTRATISTA.id, empresaId: EMPRESA.id, nombre: CONTRATISTA.nombre, audiencia: 'contratista' },
} as const satisfies Record<string, SesionTrabajador>;

function montar() {
  const reloj = relojEn('2026-12-09T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(
    reloj.ahora,
    [CURSO, CURSO_POLITICAS, CURSO_VISITANTES, CURSO_ETV],
    PREGUNTAS_REPO,
    conEtv(PROGRAMA_MODULOS),
    conEtv(PROGRAMA_CONTRATISTAS),
  );
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  return { ...memoria, services };
}

/** `aciertos` respuestas correctas (las primeras) y el resto incorrectas. */
/**
 * Ningún campo de clave en lo que recibe el navegador. Se busca el campo (no la palabra): el texto de las preguntas
 * dice "correctamente".
 */
const CAMPO_CLAVE = /"(?:es_?correcta|correcta)"\s*:/i;

function responder(intento: IntentoActivo, aciertos: number) {
  return {
    intentoId: intento.intentoId,
    respuestas: intento.preguntas.map((p, i) => ({
      preguntaId: p.id,
      opcionIds: [(i < aciertos ? CORRECTA : INCORRECTA).get(p.id) ?? ''],
    })),
  };
}

describe('migración 0026: contenido de la capacitación ETV', () => {
  it('10 preguntas de opción única, 4 opciones, una correcta y 10 puntos cada una (total 100)', () => {
    expect(PREGUNTAS_ETV.map((p) => p.orden)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (const p of PREGUNTAS_ETV) {
      expect(p.opciones, p.enunciado).toHaveLength(4);
      expect(
        p.opciones.filter((o) => o.correcta),
        p.enunciado,
      ).toHaveLength(1);
      expect(p.puntos).toBe(10);
    }
    expect(PREGUNTAS_ETV.reduce((t, p) => t + p.puntos, 0)).toBe(100);
    // b, d, a, c, b, a, d, c, b, d (la marcada con * en el enunciado del pedido).
    expect(PREGUNTAS_ETV.map((p) => p.opciones.findIndex((o) => o.correcta))).toEqual([1, 3, 0, 2, 1, 0, 3, 2, 1, 3]);
    expect(MIGRACION).toMatch(/'tipo', 'unica'/);
  });

  it('evaluación: 10 por intento, aprueba con 80 puntos, video de Stream de 406 s', () => {
    expect(CURSO_ETV).toMatchObject({ preguntasPorIntento: 10, notaMinima: 80, maxIntentos: 3 });
    expect(MIGRACION).toMatch(/modo_nota = 'puntaje'/);
    expect(CURSO_ETV.streamId).toBe('df2f945a278a543d0fcc8d4f319fd8d0');
    expect(CURSO_ETV.duracionSeg).toBe(406);
  });

  it('los dos programas reciben una versión nueva (borrador → publicar), sin editar la publicada', () => {
    expect(MIGRACION).toMatch(/foreach v_audiencia in array array\['trabajador', 'contratista'\]/);
    expect(MIGRACION).toMatch(/public\.contenido_borrador_programa\(v_empresa, v_audiencia, null\)/);
    expect(MIGRACION).toMatch(/public\.contenido_publicar_programa\(v_programa, null\)/);
    expect(MIGRACION).toMatch(/jsonb_build_object\('evaluacion', true, 'peligros', false\)/);
    // Una base nueva (seed después de las migraciones) recibe el mismo bloque.
    const bloque = MIGRACION.slice(MIGRACION.indexOf('do $$'));
    expect(SEED).toContain(bloque.trimEnd());
  });
});

describe('capacitación ETV en los programas y su calificación (servidor)', () => {
  it.each([
    ['trabajador', ID_TRABAJADOR],
    ['contratista', ID_CONTRATISTA],
  ] as const)('aparece al final del programa de %s, obligatoria y pendiente', async (audiencia, actividadId) => {
    const { services } = montar();
    const programa = await services.programa.obtener(SESIONES[audiencia]);
    const ultima = programa.programa.secciones.at(-1)?.actividades.at(-1);
    expect(ultima).toMatchObject({ id: actividadId, titulo: TITULO, tipo: 'modulo', obligatoria: true });
    expect(programa.estados.find((e) => e.actividadId === actividadId)).toMatchObject({ estado: 'pendiente' });
  });

  it.each(['trabajador', 'contratista'] as const)('%s: 7/10 (70 puntos) reprueba y 8/10 (80 puntos) aprueba', async (audiencia) => {
    const { services, completarVideo } = montar();
    const sesion = SESIONES[audiencia];
    await completarVideo(sesion.trabajadorId, CURSO_ETV.id);

    const primero = await services.evaluacion.iniciarIntento(sesion, CURSO_ETV.id);
    expect(primero.preguntas).toHaveLength(10);
    expect(JSON.stringify(primero)).not.toMatch(CAMPO_CLAVE);
    const reprobado = await services.evaluacion.enviarRespuestas(sesion, primero.intentoId, responder(primero, 7));
    expect(reprobado).toMatchObject({ aprobado: false, puntaje: 70, total: 100, notaMinima: 80, intentosRestantes: 2 });

    const segundo = await services.evaluacion.iniciarIntento(sesion, CURSO_ETV.id);
    const aprobado = await services.evaluacion.enviarRespuestas(sesion, segundo.intentoId, responder(segundo, 8));
    expect(aprobado).toMatchObject({ aprobado: true, puntaje: 80, total: 100, notaMinima: 80 });
    expect(JSON.stringify(aprobado)).not.toMatch(CAMPO_CLAVE);
    expect(JSON.stringify(reprobado)).not.toMatch(CAMPO_CLAVE);
  });
});
