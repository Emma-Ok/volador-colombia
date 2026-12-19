import { readFileSync } from 'node:fs';
import { AsistenciaModulo, FormularioAsistencia, calificarAsistencia, type RespuestaAsistencia } from '@volador/shared';
import { actosCondiciones, evaluacionPoliticas, induccionGeneral, peligrosControles } from '@volador/shared/asistencia/plantillas';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { createServices } from '../src/aplicacion/index.ts';
import type { ProgramaEmpresa } from '../src/puertos/programa.ts';
import {
  ADMIN,
  CEDULA,
  CODIGO,
  CONFIG_PRUEBAS,
  CURSO_POLITICAS,
  FECHA,
  MOD,
  PROGRAMA_MODULOS,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
} from './fakes.ts';

/** Los formularios oficiales de la responsable SST, de punta a punta en el portal. */
const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };
const RUTA = `/api/sst/modulos/${MOD.politicas}/asistencia`;
const PLANTILLAS = { induccionGeneral, evaluacionPoliticas, actosCondiciones, peligrosControles };

/** Todo bien respondido: la correcta, "Sí", todas las casillas y las declaraciones aceptadas. */
function respuestasBien(f: FormularioAsistencia): RespuestaAsistencia {
  const respuestas: RespuestaAsistencia = {};
  for (const c of f.campos) {
    if (c.tipo === 'fecha') respuestas[c.id] = '2026-12-15';
    if (c.tipo === 'opcion_unica') respuestas[c.id] = c.correcta ?? c.opciones[0] ?? '';
    if (c.tipo === 'si_no') respuestas[c.id] = 'Sí';
    if (c.tipo === 'casillas') respuestas[c.id] = c.opciones.map((o) => o.replaceAll('{proyecto}', 'Cobrasco'));
    if (c.tipo === 'aceptacion') respuestas[c.id] = true;
  }
  return respuestas;
}

/** Todo bien salvo las preguntas con esos ids. */
function fallandoIds(f: FormularioAsistencia, ...ids: string[]): RespuestaAsistencia {
  const respuestas = respuestasBien(f);
  for (const c of f.campos) {
    if (c.tipo === 'opcion_unica' && ids.includes(c.id)) respuestas[c.id] = c.opciones.find((o) => o !== c.correcta) ?? '';
  }
  return respuestas;
}

/** Falla las primeras `n` preguntas calificadas. */
function fallando(f: FormularioAsistencia, n: number): RespuestaAsistencia {
  const respuestas = respuestasBien(f);
  const preguntas = f.campos.flatMap((c) => (c.tipo === 'opcion_unica' && c.correcta !== undefined ? [c] : []));
  for (const c of preguntas.slice(0, n)) respuestas[c.id] = c.opciones.find((o) => o !== c.correcta) ?? '';
  return respuestas;
}

function programaCon(formulario: FormularioAsistencia): ProgramaEmpresa {
  return {
    ...PROGRAMA_MODULOS,
    formularios: { [MOD.politicas]: formulario },
    secciones: PROGRAMA_MODULOS.secciones.map((s) => ({
      ...s,
      actividades: s.actividades.map((a) =>
        a.id === MOD.politicas && a.tipo === 'modulo' ? { ...a, config: { ...a.config, formularioAsistencia: true } } : a,
      ),
    })),
  };
}

async function montar(formulario: FormularioAsistencia) {
  const reloj = relojEn('2026-12-15T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora, undefined, undefined, programaCon(formulario));
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  const app = createApp(() => services);
  const pedir = (method: string, path: string, cookie = '', body?: unknown) =>
    app.request(
      path,
      {
        method,
        headers: { cookie, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
      ENV,
    );
  const login = await pedir('POST', '/api/sst/login', '', { codigoEmpresa: CODIGO, cedula: CEDULA, fechaExpedicion: FECHA });
  const persona = (login.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  await memoria.completarVideo(TRABAJADOR.id, CURSO_POLITICAS.id);
  const ver = async () => (await pedir('GET', RUTA, persona)).text();
  return {
    ...memoria,
    ver,
    enviar: async (respuestas: RespuestaAsistencia) => {
      const { faltantes } = AsistenciaModulo.parse(JSON.parse(await ver()));
      const datos = { empresa: { otro: 'Acme SAS' }, cargo: 'Guía', correo: 'ana@acme.co' };
      const preregistro = Object.fromEntries(faltantes.map((f) => [f, datos[f]]));
      const res = await pedir('POST', RUTA, persona, { respuestas, ...(faltantes.length > 0 ? { preregistro } : {}) });
      expect(res.status).toBe(201);
      return (await res.json()) as unknown;
    },
    estado: async () => {
      const r = (await (await pedir('GET', '/api/sst/programa', persona)).json()) as { estados: { actividadId: string; estado: string }[] };
      return r.estados.find((e) => e.actividadId === MOD.politicas)?.estado;
    },
    avisos: () => memoria.notificaciones.bandeja.filter((n) => n.evento === 'asistencia_refuerzo').map((n) => n.adminId),
  };
}

describe('plantillas oficiales', () => {
  it.each(Object.entries(PLANTILLAS))('%s pasa el esquema sin cambios y sin letras en las opciones', (_nombre, plantilla) => {
    expect(FormularioAsistencia.parse(structuredClone(plantilla))).toEqual(plantilla);
    const opciones = plantilla.campos.flatMap((c) => ('opciones' in c ? c.opciones : []));
    expect(opciones.filter((o) => /^[a-c][.)]\s/i.test(o) || o !== o.trim())).toEqual([]);
  });

  it('la migración 0035 siembra exactamente estas plantillas', () => {
    const sql = readFileSync(new URL('../../supabase/migrations/0035_formularios_asistencia_oficiales.sql', import.meta.url), 'utf8');
    const sembrados = [...sql.matchAll(/\$form\$(.*?)\$form\$/gs)].map((m) => JSON.parse(m[1] ?? '') as unknown);
    expect(sembrados).toEqual([induccionGeneral, evaluacionPoliticas]);
  });

  it('la migración 0039 siembra exactamente estas plantillas', () => {
    const sql = readFileSync(new URL('../../supabase/migrations/0039_formularios_peligros_y_actos.sql', import.meta.url), 'utf8');
    const sembrados = [...sql.matchAll(/\$form\$(.*?)\$form\$/gs)].map((m) => JSON.parse(m[1] ?? '') as unknown);
    expect(sembrados).toEqual([peligrosControles, actosCondiciones]);
  });

  it('peligros y controles: 7 preguntas que suman 100, solo nombre y documento precargados, aprueba con 80', () => {
    const puntos = peligrosControles.campos.flatMap((c) => (c.tipo === 'opcion_unica' ? [c.puntos] : []));
    expect(puntos).toEqual([14, 15, 14, 14, 15, 14, 14]);
    expect(puntos.reduce<number>((a, b) => a + (b ?? 0), 0)).toBe(100);
    expect(peligrosControles.campos.filter((c) => c.tipo === 'precargado').map((c) => c.id)).toEqual(['nombre', 'documento']);
    expect(peligrosControles.calificacion).toEqual({ notaMinima: 80, bloqueante: true });
    const bien = respuestasBien(peligrosControles);
    expect(calificarAsistencia(peligrosControles, bien).puntaje).toBe(100);
    expect(calificarAsistencia(peligrosControles, fallandoIds(peligrosControles, 'p1'))).toMatchObject({ puntaje: 86, aprobado: true });
    expect(calificarAsistencia(peligrosControles, fallandoIds(peligrosControles, 'p2'))).toMatchObject({ puntaje: 85, aprobado: true });
    expect(calificarAsistencia(peligrosControles, fallandoIds(peligrosControles, 'p1', 'p3'))).toMatchObject({
      puntaje: 72,
      aprobado: false,
    });
  });

  it('la empresa siempre sale del pre-registro, nunca de una lista del formulario', () => {
    for (const { campos } of Object.values(PLANTILLAS)) {
      expect(campos.filter((c) => /empresa/i.test(c.id)).every((c) => c.tipo === 'precargado')).toBe(true);
    }
  });

  it('políticas: 10 preguntas de 10 puntos con las correctas de la responsable SST', () => {
    const preguntas = evaluacionPoliticas.campos.flatMap((c) => (c.tipo === 'opcion_unica' ? [c] : []));
    expect(preguntas.map((p) => p.puntos)).toEqual(Array<number>(10).fill(10));
    expect(preguntas.map((p) => 'ABC'[p.opciones.indexOf(p.correcta ?? '')]).join('')).toBe('BCBCCCBCCB');
  });
});

describe('en el portal', () => {
  it.each(Object.entries(PLANTILLAS))('%s: el GET no trae correctas, puntos ni reglas', async (_nombre, plantilla) => {
    const m = await montar(plantilla);
    const texto = await m.ver();
    expect(texto).not.toMatch(/"correcta"|"puntos"|alertaSi|bloqueaSi|\{proyecto\}/);
    AsistenciaModulo.parse(JSON.parse(texto));
  });

  it('el barajado es estable para la misma persona y guarda el texto elegido', async () => {
    const m = await montar(evaluacionPoliticas);
    const primera = await m.ver();
    expect(await m.ver()).toBe(primera);
    const { campos } = AsistenciaModulo.parse(JSON.parse(primera)).formulario;
    const orden = (lista: readonly { tipo: string }[]) =>
      lista.flatMap((c) => ('opciones' in c && c.tipo === 'opcion_unica' ? [c.opciones as readonly string[]] : []));
    expect(orden(campos)).not.toEqual(orden(evaluacionPoliticas.campos));
    await m.enviar(respuestasBien(evaluacionPoliticas));
    expect(m.asistencias.guardadas[0]?.respuestas['p1']).toBe('Proteger la vida, la salud y el bienestar de los trabajadores.');
  });

  it('políticas: 8 de 10 aprueba; 7 de 10 no, avisa y se puede repetir', async () => {
    const m = await montar(evaluacionPoliticas);
    expect(await m.enviar(fallando(evaluacionPoliticas, 3))).toMatchObject({ puntaje: 70, aprobado: false, registrada: false });
    expect(await m.estado()).toBe('en_progreso');
    expect(m.avisos()).toEqual([ADMIN.id]);
    expect(await m.enviar(fallando(evaluacionPoliticas, 2))).toMatchObject({ puntaje: 80, aprobado: true, registrada: true });
    expect(await m.estado()).toBe('completada');
  });

  it('peligros y controles: el GET trae el subtítulo con el proyecto; 72 no aprueba y se repite; 86 aprueba', async () => {
    const m = await montar(peligrosControles);
    const { formulario } = AsistenciaModulo.parse(JSON.parse(await m.ver()));
    expect(formulario.subtitulo).toBe('Volador Colombia S.A.S. – Proyecto Cobrasco');
    expect(await m.enviar(fallandoIds(peligrosControles, 'p1', 'p3'))).toMatchObject({ puntaje: 72, aprobado: false, registrada: false });
    expect(await m.estado()).toBe('en_progreso');
    expect(await m.enviar(fallandoIds(peligrosControles, 'p1'))).toMatchObject({ puntaje: 86, aprobado: true, registrada: true });
    expect(await m.estado()).toBe('completada');
  });

  it('inducción: confirmar "No" se guarda y avisa, pero no completa; con "Sí" queda completa', async () => {
    const m = await montar(induccionGeneral);
    const bien = respuestasBien(induccionGeneral);
    expect(await m.enviar({ ...bien, confirmacion: 'No' })).toMatchObject({
      puntaje: null,
      bloqueada: true,
      registrada: false,
      alertas: [expect.stringContaining('proyecto Cobrasco') as string],
    });
    expect(m.asistencias.guardadas.map((g) => g.valida)).toEqual([false]);
    expect(m.avisos()).toEqual([ADMIN.id]);
    expect(await m.estado()).toBe('en_progreso');
    expect(await m.enviar(bien)).toMatchObject({ bloqueada: false, registrada: true, alertas: [] });
    expect(await m.estado()).toBe('completada');
  });

  it('actos y condiciones: "Parcialmente" y fallar preguntas avisan sin bloquear', async () => {
    const m = await montar(actosCondiciones);
    expect(JSON.parse(await m.ver())).toMatchObject({ formulario: { mostrarReportes: true } });
    const r = await m.enviar({ ...fallando(actosCondiciones, 1), comprension: 'Parcialmente' });
    expect(r).toMatchObject({ puntaje: 50, aprobado: true, registrada: true });
    expect((r as { alertas: string[] }).alertas).toHaveLength(2);
    expect(m.avisos()).toEqual([ADMIN.id]);
    expect(await m.estado()).toBe('completada');
    expect(calificarAsistencia(actosCondiciones, respuestasBien(actosCondiciones)).puntaje).toBe(100);
  });
});
