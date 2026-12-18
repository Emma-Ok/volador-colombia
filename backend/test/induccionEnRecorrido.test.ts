import { readFileSync } from 'node:fs';
import { EnvioPeligrosPayloadSchema, type SesionTrabajador } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createServices } from '../src/aplicacion/index.ts';
import {
  ADMIN,
  CONFIG_PRUEBAS,
  CONTRATISTA,
  CURSO,
  CURSO_INDUCCION,
  CURSO_POLITICAS,
  CURSO_VISITANTES,
  EMPRESA,
  PROGRAMA_INDUCCION,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
  valor,
} from './fakes.ts';

/** La inducción general dentro del recorrido: su estado en `GET /programa` y el aviso `induccion_completada`. */

const SST_2 = { id: '66666666-6666-4666-8666-000000000002', empresaId: EMPRESA.id, email: 'sst2@volador.test', nombre: 'Segundo SST' };
const CONSULTA = { id: '66666666-6666-4666-8666-000000000003', empresaId: EMPRESA.id, email: 'consulta@volador.test', nombre: 'Consulta' };

const TEXTO = 'El piso del área de despacho se moja cuando llueve y hay riesgo de caída.';
const ABIERTA = EnvioPeligrosPayloadSchema.parse({
  cursoId: CURSO_INDUCCION.id,
  modo: 'abierta',
  respuestas: { peligros_puesto: TEXTO, peligros_urgentes: TEXTO, recomendaciones: TEXTO },
});
const PROGRAMA_ABIERTO = {
  ...PROGRAMA_INDUCCION,
  secciones: PROGRAMA_INDUCCION.secciones.map((s) => ({
    ...s,
    actividades: s.actividades.map((a) => (a.tipo === 'modulo' ? { ...a, config: { ...a.config, peligrosModo: 'abierta' as const } } : a)),
  })),
};

type Persona = typeof TRABAJADOR;
const enPrograma = (t: Persona): SesionTrabajador => ({
  trabajadorId: t.id,
  empresaId: t.empresaId,
  nombre: t.nombre,
  audiencia: t.tipo === 'Contratista' ? 'contratista' : 'trabajador',
});
const enInduccion = (t: Persona): SesionTrabajador => ({ ...enPrograma(t), audiencia: 'induccion' });

function montar(conInduccion = true) {
  const reloj = relojEn('2026-12-18T15:00:00.000Z');
  const cursos = [CURSO, CURSO_POLITICAS, CURSO_VISITANTES, ...(conInduccion ? [CURSO_INDUCCION] : [])];
  const memoria = crearRepositoriosEnMemoria(
    reloj.ahora,
    cursos,
    undefined,
    undefined,
    undefined,
    conInduccion ? PROGRAMA_ABIERTO : undefined,
  );
  memoria.admins.push({ ...SST_2, rol: 'sst' }, { ...CONSULTA, rol: 'consulta' });
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  const resumen = async (t: Persona) => (await services.programa.obtener(enPrograma(t))).induccion;
  const completar = async (t: Persona) => {
    await memoria.aprobarEvaluacion(t.id, CURSO_INDUCCION.id);
    await valor(services.peligros.registrar(enInduccion(t), CURSO_INDUCCION.id, ABIERTA));
    await services.programa.obtener(enInduccion(t));
  };
  const avisos = () => memoria.notificaciones.bandeja.filter((n) => n.evento === 'induccion_completada');
  return { ...memoria, services, reloj, resumen, completar, avisos };
}

describe('estado de la inducción general en GET /programa (sidebar)', () => {
  it('sin la audiencia publicada, no hay inducción en el programa', async () => {
    const m = montar(false);
    expect((await m.services.programa.obtener(enPrograma(TRABAJADOR))).induccion).toBeUndefined();
  });

  it('publicada y sin empezar: pendiente', async () => {
    const m = montar();
    expect(await m.resumen(TRABAJADOR)).toEqual({ paso: 'pendiente', certificadoCodigo: null });
  });

  it('con el video a medias: «video» con su porcentaje', async () => {
    const m = montar();
    await m.services.programa.obtener(enInduccion(TRABAJADOR));
    const registro = await m.repos.progreso.ensure(TRABAJADOR.id, CURSO_INDUCCION.id);
    const cambios = { segundosVistos: 40, maxPosicion: 40, porcentaje: 40, completadoAt: null, updatedAt: '2026-12-18T15:01:00.000Z' };
    await m.repos.progreso.updateSiNoCambio(registro.id, registro.updatedAt, cambios);
    expect(await m.resumen(TRABAJADOR)).toMatchObject({ paso: 'video', porcentajeVideo: 40, certificadoCodigo: null });
  });

  it('con el video completo: evaluación; aprobada: peligros; con IND: completada y su código', async () => {
    const m = montar();
    await m.completarVideo(TRABAJADOR.id, CURSO_INDUCCION.id);
    expect((await m.resumen(TRABAJADOR))?.paso).toBe('evaluacion');
    await m.aprobarEvaluacion(TRABAJADOR.id, CURSO_INDUCCION.id);
    expect((await m.resumen(TRABAJADOR))?.paso).toBe('peligros');
    await valor(m.services.peligros.registrar(enInduccion(TRABAJADOR), CURSO_INDUCCION.id, ABIERTA));
    await m.services.programa.obtener(enInduccion(TRABAJADOR));
    expect(await m.resumen(TRABAJADOR)).toEqual({ paso: 'completada', certificadoCodigo: expect.stringMatching(/^IND-\d{4}$/) });
  });

  it('el contratista también la ve, y completarla no cambia el N/total ni el certificado del programa', async () => {
    const m = montar();
    const antes = (await m.services.programa.obtener(enPrograma(TRABAJADOR))).progreso;
    expect((await m.resumen(CONTRATISTA))?.paso).toBe('pendiente');
    await m.completar(TRABAJADOR);
    const despues = await m.services.programa.obtener(enPrograma(TRABAJADOR));
    expect(despues.induccion?.paso).toBe('completada');
    expect(despues.progreso).toEqual(antes);
    expect(despues.progreso.certificado.codigo ?? '').not.toMatch(/^IND-/);
  });
});

describe('aviso induccion_completada a los responsables SST', () => {
  it('al emitir el IND: una notificación por cada admin sst, ninguna para consulta, con el texto y el enlace a su ficha', async () => {
    const m = montar();
    await m.completar(TRABAJADOR);
    const avisos = m.avisos();
    expect(avisos.map((n) => n.adminId).sort()).toEqual([ADMIN.id, SST_2.id].sort());
    expect(avisos.some((n) => n.adminId === CONSULTA.id)).toBe(false);
    const codigo = (await m.resumen(TRABAJADOR))?.certificadoCodigo ?? '';
    expect(avisos[0]?.mensaje).toBe(`${TRABAJADOR.nombre} completó la inducción general (${codigo}).`);
    expect(avisos[0]?.enlace).toBe(`/admin/trabajadores/${TRABAJADOR.id}#induccion-titulo`);
    expect(avisos[0]?.prioridad).toBe('baja');
  });

  it('el aviso de peligros va antes que el del certificado y el certificado genérico no se repite', async () => {
    const m = montar();
    await m.completar(TRABAJADOR);
    const eventos = m.notificaciones.bandeja.filter((n) => n.adminId === ADMIN.id).map((n) => n.evento);
    expect(eventos.indexOf('reporte_riesgo_nuevo')).toBeLessThan(eventos.indexOf('induccion_completada'));
    expect(eventos).not.toContain('certificado_emitido');
  });

  it('a un contratista lo lleva a su ficha de contratistas', async () => {
    const m = montar();
    await m.completar(CONTRATISTA);
    expect(m.avisos()[0]?.enlace).toBe(`/admin/contratistas/${CONTRATISTA.id}#induccion-titulo`);
  });

  it('con la regla apagada no se crea', async () => {
    const m = montar();
    const regla = m.notificaciones.reglas.find((r) => r.evento === 'induccion_completada');
    if (!regla) throw new Error('falta la regla por defecto');
    Object.assign(regla, { activa: false });
    await m.completar(TRABAJADOR);
    expect(m.avisos()).toHaveLength(0);
  });

  it('una persona de prueba o retirada no notifica', async () => {
    const m = montar();
    await m.situaciones.repo.marcarPrueba(TRABAJADOR.id, EMPRESA.id, true);
    await m.completar(TRABAJADOR);
    expect(m.avisos()).toHaveLength(0);
    await m.situaciones.repo.retirar(CONTRATISTA.id, EMPRESA.id, { fecha: '2026-12-18', motivo: 'Prueba', adminId: ADMIN.id });
    await m.completar(CONTRATISTA);
    expect(m.avisos()).toHaveLength(0);
  });

  it('si la notificación falla, el certificado igual se emite', async () => {
    const m = montar();
    m.notificaciones.fallar.activo = true;
    await m.completar(TRABAJADOR);
    m.notificaciones.fallar.activo = false;
    expect((await m.resumen(TRABAJADOR))?.paso).toBe('completada');
  });
});

describe('restricción del enlace en la base (0041)', () => {
  it('admite el ancla de la ficha: el enlace del aviso cumple la restricción de `notificaciones`', () => {
    const sql = readFileSync(
      new URL('../../supabase/migrations/0041_induccion_evaluacion_y_peligros_abiertos.sql', import.meta.url),
      'utf8',
    );
    const patron = /notificaciones_enlace_check\s+check \(enlace is null or enlace ~ '([^']+)'\)/.exec(sql)?.[1];
    if (!patron) throw new Error('falta la restricción del enlace en la 0041');
    const regex = new RegExp(patron);
    expect(regex.test(`/admin/trabajadores/${TRABAJADOR.id}#induccion-titulo`)).toBe(true);
    expect(regex.test(`/admin/contratistas/${CONTRATISTA.id}#induccion-titulo`)).toBe(true);
    expect(regex.test('/admin/trabajadores/1')).toBe(true);
    expect(regex.test('https://otro.example/admin')).toBe(false);
    expect(regex.test('/admin#<script>')).toBe(false);
  });
});
