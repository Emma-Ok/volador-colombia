import { describe, expect, it, vi } from 'vitest';
import { conCache, crearMemoriasContenido, delGestor } from '../src/adaptadores/cache/repositorios.ts';
import { crearMemoria, recordar } from '../src/adaptadores/cache/memoria.ts';
import { streamConCache } from '../src/adaptadores/cache/stream.ts';
import { crearLectorCiclos } from '../src/adaptadores/supabase/ciclos.ts';
import type { Db } from '../src/adaptadores/supabase/cliente.ts';
import type { Repositories } from '../src/puertos/index.ts';
import type { DetalleStream } from '../src/puertos/stream.ts';
import { configurarMetricas, medirFetch, nuevasMetricas } from '../src/lib/metricas.ts';

const MINUTO = 60_000;

/** Reloj en milisegundos que avanza a mano. */
function reloj() {
  let t = 1_000_000;
  return { ahora: () => t, avanzar: (ms: number) => (t += ms) };
}

const programa = (id: string, estado: string, empresaId = 'empresa-a') => ({ id, estado, empresaId, secciones: [{ actividades: [] }] });

/** Repositorios con solo lo que toca la caché; cada método es un espía. */
function montar(parcial: Record<string, Record<string, unknown>> = {}) {
  const r = reloj();
  const memorias = crearMemoriasContenido(r.ahora);
  const repos = {
    programas: {},
    evaluacion: {},
    formatos: {},
    peligros: {},
    marca: {},
    contenido: {},
    ...parcial,
  } as unknown as Repositories;
  return { ...r, memorias, repos, cacheados: conCache(repos, memorias), gestor: delGestor(repos, memorias) };
}

describe('memoria del isolate', () => {
  it('guarda hasta que vence y saca lo más antiguo al llegar al máximo', () => {
    const { ahora, avanzar } = reloj();
    const m = crearMemoria<string>({ vidaMs: 100, maximo: 2, ahora });
    m.guardar('a', '1');
    m.guardar('b', '2');
    m.guardar('c', '3');
    expect([m.leer('a'), m.leer('b'), m.leer('c')]).toEqual([undefined, '2', '3']);
    avanzar(100);
    expect(m.leer('c')).toBeUndefined();
  });

  it('congela lo guardado: ninguna petición puede cambiarle el contenido a otra', () => {
    const m = crearMemoria<{ lista: number[] }>({ vidaMs: 100, maximo: 2 });
    const valor = { lista: [1] };
    m.guardar('a', valor);
    expect(() => m.leer('a')?.lista.push(2)).toThrow(TypeError);
  });

  it('no guarda null ni los errores', async () => {
    const m = crearMemoria<string>({ vidaMs: 100, maximo: 2 });
    const buscar = vi
      .fn<() => Promise<string | null>>()
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('bd'))
      .mockResolvedValue('ok');
    expect(await recordar(m, 'a', buscar)).toBeNull();
    await expect(recordar(m, 'a', buscar)).rejects.toThrow('bd');
    expect(await recordar(m, 'a', buscar)).toBe('ok');
    expect(await recordar(m, 'a', buscar)).toBe('ok');
    expect(buscar).toHaveBeenCalledTimes(3);
  });
});

describe('programas en memoria', () => {
  it('una versión publicada se lee una vez por minuto', async () => {
    const findPorId = vi.fn(async (id: string) => programa(id, 'publicado'));
    const { cacheados, avanzar } = montar({ programas: { findPorId } });
    await cacheados.programas.findPorId('p1');
    await cacheados.programas.findPorId('p1');
    expect(findPorId).toHaveBeenCalledTimes(1);
    avanzar(MINUTO);
    await cacheados.programas.findPorId('p1');
    expect(findPorId).toHaveBeenCalledTimes(2);
  });

  it('un borrador no se guarda', async () => {
    const findPorId = vi.fn(async (id: string) => programa(id, 'borrador'));
    const { cacheados } = montar({ programas: { findPorId } });
    await cacheados.programas.findPorId('p1');
    await cacheados.programas.findPorId('p1');
    expect(findPorId).toHaveBeenCalledTimes(2);
  });

  it('cuál es la publicada se pregunta siempre a la base, y por empresa', async () => {
    let vigente = 'v1';
    const findActivoDeEmpresa = vi.fn(async (empresaId: string) => programa(`${empresaId}-${vigente}`, 'publicado', empresaId));
    const findPorId = vi.fn();
    const { cacheados } = montar({ programas: { findActivoDeEmpresa, findPorId } });
    expect((await cacheados.programas.findActivoDeEmpresa('a', 'trabajador'))?.id).toBe('a-v1');
    vigente = 'v2';
    expect((await cacheados.programas.findActivoDeEmpresa('a', 'trabajador'))?.id).toBe('a-v2');
    expect((await cacheados.programas.findActivoDeEmpresa('b', 'trabajador'))?.empresaId).toBe('b');
    // Lo recién leído sirve por id, con su propia empresa.
    expect((await cacheados.programas.findPorId('a-v2'))?.empresaId).toBe('a');
    expect(findPorId).not.toHaveBeenCalled();
  });

  it('el gestor lee siempre de la base y, al publicar, vacía la memoria', async () => {
    const findPorId = vi.fn(async (id: string) => programa(id, 'publicado'));
    const { cacheados, gestor } = montar({ programas: { findPorId }, contenido: { publicarPrograma: async () => true } });
    await cacheados.programas.findPorId('p1');
    await gestor.programas.findPorId('p1');
    expect(findPorId).toHaveBeenCalledTimes(2);
    expect(await gestor.contenido.publicarPrograma('p2', 'admin')).toBe(true);
    await cacheados.programas.findPorId('p1');
    expect(findPorId).toHaveBeenCalledTimes(3);
  });
});

describe('formatos, preguntas e imágenes en memoria', () => {
  it('un formato de una empresa nunca responde a otra', async () => {
    const findFormato = vi.fn(async (id: string, empresaId: string) => (empresaId === 'a' ? { id, empresaId } : null));
    const { cacheados } = montar({ formatos: { findFormato } });
    expect(await cacheados.formatos.findFormato('f1', 'a')).toMatchObject({ empresaId: 'a' });
    expect(await cacheados.formatos.findFormato('f1', 'b')).toBeNull();
  });

  it('las preguntas de un intento: solo se piden las que faltan', async () => {
    const findPreguntas = vi.fn(async (ids: readonly string[]) => ids.map((id) => ({ id })));
    const { cacheados } = montar({ evaluacion: { findPreguntas } });
    await cacheados.evaluacion.findPreguntas(['1', '2']);
    const todas = await cacheados.evaluacion.findPreguntas(['2', '3', '1']);
    expect(findPreguntas.mock.calls).toEqual([[['1', '2']], [['3']]]);
    expect(todas.map((p) => p.id).sort((a, b) => a.localeCompare(b))).toEqual(['1', '2', '3']);
  });

  it('cada lectura de una imagen es una copia', async () => {
    const descargarImagen = vi.fn(async () => new Uint8Array([1, 2, 3]));
    const { cacheados } = montar({ marca: { descargarImagen } });
    const primera = await cacheados.marca.descargarImagen('logo.png');
    primera?.fill(0);
    expect(await cacheados.marca.descargarImagen('logo.png')).toEqual(new Uint8Array([1, 2, 3]));
    expect(descargarImagen).toHaveBeenCalledTimes(1);
  });
});

describe('estado de los videos en Stream', () => {
  it('la lista usa la última respuesta; "Actualizar estado" pregunta siempre', async () => {
    const detalle = vi.fn(async (): Promise<DetalleStream> => ({ estado: 'procesando', duracionSeg: null, miniaturaUrl: null }));
    const memoria = crearMemoria<DetalleStream>({ vidaMs: 30_000, maximo: 10 });
    const stream = streamConCache({ crearSubida: vi.fn(), detalle }, memoria);
    await stream?.detalle('v', { reciente: true });
    await stream?.detalle('v', { reciente: true });
    expect(detalle).toHaveBeenCalledTimes(1);
    await stream?.detalle('v');
    expect(detalle).toHaveBeenCalledTimes(2);
  });
});

describe('ciclo de la persona', () => {
  it('el que trae la sesión evita la consulta; el de otra persona sí se lee', async () => {
    const maybeSingle = vi.fn(async () => ({ data: { ciclo: 3, ciclo_formatos: 2 }, error: null }));
    const db = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }) } as unknown as Db;
    const { cicloDe, recordar: recordarCiclo } = crearLectorCiclos(db);
    recordarCiclo('t1', { ciclo: 2, cicloFormatos: 1 });
    expect(await cicloDe('t1')).toEqual({ ciclo: 2, cicloFormatos: 1 });
    expect(maybeSingle).not.toHaveBeenCalled();
    expect(await cicloDe('t2')).toEqual({ ciclo: 3, cicloFormatos: 2 });
  });
});

describe('métricas de la petición', () => {
  it('cuenta consultas (también las que fallan) y aciertos de caché', async () => {
    const metricas = nuevasMetricas();
    configurarMetricas(() => metricas);
    const base = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('ok')).mockRejectedValueOnce(new Error('red'));
    const medido = medirFetch(base);
    await medido('https://bd.test');
    await expect(medido('https://bd.test')).rejects.toThrow('red');
    const m = crearMemoria<string>({ vidaMs: 100, maximo: 2 });
    m.leer('a');
    m.guardar('a', '1');
    m.leer('a');
    configurarMetricas(() => undefined);
    expect(metricas).toMatchObject({ consultas: 2, cacheAciertos: 1, cacheFallos: 1 });
  });
});
