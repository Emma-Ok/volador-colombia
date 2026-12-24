import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ApiResult } from '../src/core/api/cliente';
import { crearCola, esperaTrasIntentos, ESPERAS_COLA_MS, type NuevaPendiente } from '../src/core/pwa/cola/cola';
import type { AlmacenCola, Pendiente } from '../src/core/pwa/cola/tipos';
import { esDuplicadoSst, esPendienteSst, type DatosSst, type PendienteSst } from '../src/modules/sst/services/cola/datos';
import { Rechazados } from '../src/modules/sst/components/programa/shell/EstadoConexion';
import { COLA_INICIAL, reducirCola } from '../src/modules/sst/services/cola/useColaPendiente';

const ANA = 'trabajador-ana';
const LUIS = 'trabajador-luis';

/** Almacén en memoria con la misma interfaz que IndexedDB. */
function almacenMemoria(): AlmacenCola<DatosSst> & { readonly filas: Map<string, PendienteSst> } {
  const filas = new Map<string, PendienteSst>();
  let dueno: string | null = null;
  return {
    filas,
    todos: async () => [...filas.values()],
    guardar: async (p) => void filas.set(p.id, p),
    borrar: async (id) => void filas.delete(id),
    vaciar: async () => filas.clear(),
    leerDueno: async () => dueno,
    guardarDueno: async (d) => {
      dueno = d;
    },
  };
}

const ok = (data: unknown = { ok: true }): ApiResult<unknown> => ({ ok: true, data });
const falla = (status: number, codigo: string): ApiResult<unknown> => ({ ok: false, status, codigo, mensaje: `mensaje ${codigo}` });
const SIN_RED = falla(0, 'sin_red');

function formato(actividadId: string): NuevaPendiente<DatosSst> {
  return {
    datos: { tipo: 'formato', audiencia: 'trabajador', actividadId, payload: { datos: { nombre: 'x' }, firma: null } },
    ref: `formato:${actividadId}`,
    etiqueta: `Formato ${actividadId}`,
  };
}

const peligros: NuevaPendiente<DatosSst> = {
  datos: {
    tipo: 'peligros',
    audiencia: 'trabajador',
    payload: { cursoId: 'curso', area: 'Bodega', actividad: 'Carga', items: [{ peligroId: 'p1', nivelPercibido: 'alto' }] },
  },
  ref: 'peligros:curso',
  etiqueta: 'Identificación de peligros',
};

/** Cola con reloj y ids controlados; `respuestas` es la fila de resultados que devuelve el servidor, en orden. */
function montar(respuestas: ApiResult<unknown>[] = []) {
  const almacen = almacenMemoria();
  let ahora = 1_000;
  let siguienteId = 0;
  const ejecutar = vi.fn(async (_p: Pendiente<DatosSst>) => respuestas.shift() ?? ok());
  const cola = crearCola<DatosSst>({
    almacen,
    ejecutar,
    esDuplicado: esDuplicadoSst,
    ahora: () => ahora,
    nuevoId: () => `id-${++siguienteId}`,
  });
  const avanzar = (ms: number) => {
    ahora += ms;
  };
  return { cola, almacen, ejecutar, avanzar, respuestas };
}

describe('encolar', () => {
  it('sin dueño conocido no guarda nada', async () => {
    const { cola, almacen } = montar();
    expect(await cola.encolar(formato('a'))).toBeNull();
    expect(almacen.filas.size).toBe(0);
  });

  it('guarda con el dueño de la sesión y sin intentos', async () => {
    const { cola } = montar();
    await cola.iniciarSesion(ANA);
    const p = await cola.encolar(formato('a'));
    expect(p).toMatchObject({ id: 'id-1', ref: 'formato:a', dueno: ANA, intentos: 0, proximoIntento: 0, creado: 1_000 });
  });

  it('no duplica: la misma ref devuelve la pendiente que ya estaba', async () => {
    const { cola, almacen } = montar();
    await cola.iniciarSesion(ANA);
    const primera = await cola.encolar(formato('a'));
    const segunda = await cola.encolar({ ...formato('a'), etiqueta: 'otra vez' });
    expect(segunda).toEqual(primera);
    expect(almacen.filas.size).toBe(1);
  });

  it('conserva la clave de idempotencia que ya se usó con red (subidas)', async () => {
    const { cola } = montar();
    await cola.iniciarSesion(ANA);
    const archivo = new Blob(['%PDF'], { type: 'application/pdf' });
    const p = await cola.encolar({
      datos: { tipo: 'subida', requisito: 'cedula', extra: {}, archivo, nombre: 'cedula.pdf' },
      ref: 'subida:cedula:unica',
      etiqueta: 'cedula.pdf',
      id: 'clave-del-intento',
    });
    expect(p?.id).toBe('clave-del-intento');
  });
});

describe('procesar: envío y duplicados', () => {
  it('lo enviado sale de la cola con la respuesta del servidor', async () => {
    const { cola, almacen } = montar([ok({ hash: 'abc' })]);
    await cola.iniciarSesion(ANA);
    await cola.encolar(formato('a'));
    const resumen = await cola.procesar(ANA);
    expect(resumen.detenido).toBeNull();
    expect(resumen.desenlaces).toEqual([expect.objectContaining({ tipo: 'enviado', data: { hash: 'abc' } })]);
    expect(almacen.filas.size).toBe(0);
  });

  it('el 409 de "ya estaba" cuenta como enviado (la respuesta se había perdido por la señal)', async () => {
    const { cola, almacen } = montar([falla(409, 'formato_enviado'), falla(409, 'peligros_registrados')]);
    await cola.iniciarSesion(ANA);
    await cola.encolar(formato('a'));
    await cola.encolar(peligros);
    const { desenlaces } = await cola.procesar(ANA);
    expect(desenlaces.map((d) => d.tipo)).toEqual(['ya_enviado', 'ya_enviado']);
    expect(almacen.filas.size).toBe(0);
  });

  it('un 409 de otro tipo no es "ya enviado": es un rechazo con el mensaje del servidor', async () => {
    const { cola, almacen } = montar([falla(409, 'actividad_bloqueada')]);
    await cola.iniciarSesion(ANA);
    await cola.encolar(formato('a'));
    const { desenlaces } = await cola.procesar(ANA);
    expect(desenlaces).toEqual([
      expect.objectContaining({ tipo: 'rechazado', error: expect.objectContaining({ codigo: 'actividad_bloqueada' }) }),
    ]);
    // No se borra: queda con su motivo hasta que la persona decida.
    expect(almacen.filas.get('id-1')?.rechazo).toMatchObject({ status: 409, codigo: 'actividad_bloqueada' });
  });

  it('envía en el orden en que se encoló', async () => {
    const { cola, ejecutar, avanzar } = montar();
    await cola.iniciarSesion(ANA);
    await cola.encolar(formato('primero'));
    avanzar(10);
    await cola.encolar(formato('segundo'));
    await cola.procesar(ANA);
    expect(ejecutar.mock.calls.map(([p]) => p.ref)).toEqual(['formato:primero', 'formato:segundo']);
  });
});

describe('procesar: reintentos', () => {
  it('sin red conserva la pendiente, cuenta el intento y corta la vuelta', async () => {
    const { cola, almacen, ejecutar } = montar([SIN_RED]);
    await cola.iniciarSesion(ANA);
    await cola.encolar(formato('a'));
    await cola.encolar(peligros);
    const resumen = await cola.procesar(ANA);
    expect(resumen).toEqual({ desenlaces: [], detenido: 'sin_red' });
    expect(ejecutar).toHaveBeenCalledTimes(1);
    expect(almacen.filas.get('id-1')).toMatchObject({ intentos: 1, proximoIntento: 1_000 + ESPERAS_COLA_MS[0] });
    expect(almacen.filas.size).toBe(2);
  });

  it('espera creciente entre reintentos, con tope', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 50].map(esperaTrasIntentos)).toEqual([5_000, 15_000, 30_000, 60_000, 120_000, 300_000, 300_000, 300_000]);
  });

  it('no reintenta antes de tiempo (salvo "Enviar ahora") y reintenta con la misma clave', async () => {
    const { cola, ejecutar, avanzar } = montar([SIN_RED, ok()]);
    await cola.iniciarSesion(ANA);
    await cola.encolar(formato('a'));
    await cola.procesar(ANA);
    avanzar(1_000);
    expect((await cola.procesar(ANA)).desenlaces).toEqual([]);
    expect(ejecutar).toHaveBeenCalledTimes(1);
    const forzado = await cola.procesar(ANA, { forzar: true });
    expect(forzado.desenlaces.map((d) => d.tipo)).toEqual(['enviado']);
    expect(ejecutar.mock.calls.map(([p]) => p.id)).toEqual(['id-1', 'id-1']);
  });

  it('al vencer la espera vuelve a intentar sola', async () => {
    const { cola, ejecutar, avanzar } = montar([SIN_RED, SIN_RED, ok()]);
    await cola.iniciarSesion(ANA);
    await cola.encolar(formato('a'));
    await cola.procesar(ANA);
    avanzar(esperaTrasIntentos(1));
    await cola.procesar(ANA);
    avanzar(esperaTrasIntentos(2));
    const ultimo = await cola.procesar(ANA);
    expect(ultimo.desenlaces.map((d) => d.tipo)).toEqual(['enviado']);
    expect(ejecutar).toHaveBeenCalledTimes(3);
  });

  it('un 503 o un tiempo agotado también es falla de red (se reintenta)', async () => {
    const { cola, almacen } = montar([falla(503, 'servicio_no_disponible')]);
    await cola.iniciarSesion(ANA);
    await cola.encolar(formato('a'));
    expect((await cola.procesar(ANA)).detenido).toBe('sin_red');
    expect(almacen.filas.get('id-1')?.intentos).toBe(1);
  });

  it('con la sesión vencida (401) conserva todo sin contar intentos', async () => {
    const { cola, almacen } = montar([falla(401, 'sin_sesion')]);
    await cola.iniciarSesion(ANA);
    await cola.encolar(formato('a'));
    expect((await cola.procesar(ANA)).detenido).toBe('sin_sesion');
    expect(almacen.filas.get('id-1')).toMatchObject({ intentos: 0, proximoIntento: 0 });
  });
});

describe('procesar: fallas del servidor (500 y 429)', () => {
  it.each([
    [500, 'error_interno'],
    [429, 'demasiadas_solicitudes'],
  ])('un %i conserva el envío, aplaza el reintento y no frena a los demás', async (status, codigo) => {
    const { cola, almacen, ejecutar, avanzar } = montar([falla(status, codigo), ok(), ok()]);
    await cola.iniciarSesion(ANA);
    await cola.encolar(formato('a'));
    avanzar(1);
    await cola.encolar(peligros);
    const primera = await cola.procesar(ANA);
    expect(primera.detenido).toBeNull();
    expect(primera.desenlaces.map((d) => [d.tipo, d.pendiente.ref])).toEqual([['enviado', 'peligros:curso']]);
    expect([...almacen.filas.values()]).toEqual([expect.objectContaining({ id: 'id-1', intentos: 1 })]);

    avanzar(esperaTrasIntentos(1));
    const segunda = await cola.procesar(ANA);
    expect(segunda.desenlaces.map((d) => d.tipo)).toEqual(['enviado']);
    // Con la misma clave de idempotencia.
    expect(ejecutar.mock.calls.map(([p]) => p.id)).toEqual(['id-1', 'id-2', 'id-1']);
    expect(almacen.filas.size).toBe(0);
  });

  it('un 500 que se repite nunca borra el envío', async () => {
    const { cola, almacen, avanzar } = montar(Array.from({ length: 12 }, () => falla(500, 'error_interno')));
    await cola.iniciarSesion(ANA);
    await cola.encolar(formato('a'));
    for (let n = 1; n <= 12; n++) {
      await cola.procesar(ANA);
      avanzar(esperaTrasIntentos(n));
    }
    expect(almacen.filas.get('id-1')).toMatchObject({ intentos: 12 });
    expect(almacen.filas.get('id-1')?.rechazo).toBeUndefined();
  });

  it('un 200 ilegible se reintenta: el 409 de "ya estaba" lo confirma', async () => {
    const { cola, almacen, avanzar } = montar([falla(200, 'respuesta_invalida'), falla(409, 'formato_enviado')]);
    await cola.iniciarSesion(ANA);
    await cola.encolar(formato('a'));
    expect((await cola.procesar(ANA)).desenlaces).toEqual([]);
    avanzar(esperaTrasIntentos(1));
    expect((await cola.procesar(ANA)).desenlaces.map((d) => d.tipo)).toEqual(['ya_enviado']);
    expect(almacen.filas.size).toBe(0);
  });

  it('si el anterior espera, el 409 del que depende de él no es un rechazo', async () => {
    const { cola, almacen, avanzar } = montar([falla(500, 'error_interno'), falla(409, 'actividad_bloqueada')]);
    await cola.iniciarSesion(ANA);
    await cola.encolar(formato('a'));
    avanzar(1);
    await cola.encolar(formato('b'));
    expect((await cola.procesar(ANA)).desenlaces).toEqual([]);
    expect([...almacen.filas.values()].map((p) => p.rechazo)).toEqual([undefined, undefined]);
  });

  it('si se cierra la sesión mientras se envía, la falla no vuelve a guardarlo', async () => {
    const almacen = almacenMemoria();
    const cola = crearCola<DatosSst>({
      almacen,
      esDuplicado: esDuplicadoSst,
      ejecutar: async () => {
        await cola.cerrarSesion();
        return falla(500, 'error_interno');
      },
    });
    await cola.iniciarSesion(ANA);
    await cola.encolar(formato('a'));
    await cola.procesar(ANA);
    expect(almacen.filas.size).toBe(0);
  });
});

describe('lo rechazado', () => {
  async function conRechazo(...siguientes: ApiResult<unknown>[]) {
    const montaje = montar([falla(400, 'datos_invalidos'), ...siguientes]);
    await montaje.cola.iniciarSesion(ANA);
    await montaje.cola.encolar(formato('a'));
    await montaje.cola.procesar(ANA);
    return montaje;
  }

  it('no se reintenta solo, pero sí con "Enviar ahora"', async () => {
    const { cola, almacen, ejecutar, avanzar } = await conRechazo(ok());
    avanzar(3_600_000);
    await cola.procesar(ANA);
    expect(ejecutar).toHaveBeenCalledTimes(1);
    expect((await cola.procesar(ANA, { forzar: true })).desenlaces.map((d) => d.tipo)).toEqual(['enviado']);
    expect(almacen.filas.size).toBe(0);
  });

  it('un envío nuevo de lo mismo lo reemplaza', async () => {
    const { cola, almacen } = await conRechazo();
    const nueva = await cola.encolar({ ...formato('a'), etiqueta: 'corregido' });
    expect([...almacen.filas.values()]).toEqual([nueva]);
    expect(nueva).toMatchObject({ id: 'id-2', etiqueta: 'corregido', intentos: 0 });
  });

  it('olvidarRechazado quita solo lo rechazado de esa ref', async () => {
    const { cola, almacen } = await conRechazo();
    await cola.encolar(formato('b'));
    expect(await cola.olvidarRechazado('formato:b')).toBe(false);
    expect(await cola.olvidarRechazado('formato:a')).toBe(true);
    expect([...almacen.filas.values()].map((p) => p.ref)).toEqual(['formato:b']);
  });
});

describe('dueño y cierre de sesión', () => {
  it('nunca envía lo de otra persona con la sesión actual: lo descarta', async () => {
    const { cola, almacen, ejecutar } = montar();
    await cola.iniciarSesion(ANA);
    await cola.encolar(formato('de-ana'));
    const resumen = await cola.procesar(LUIS);
    expect(resumen.desenlaces).toEqual([expect.objectContaining({ tipo: 'descartado' })]);
    expect(ejecutar).not.toHaveBeenCalled();
    expect(almacen.filas.size).toBe(0);
  });

  it('al entrar otra persona se borra lo ajeno y se conserva lo propio', async () => {
    const { cola, almacen } = montar();
    await cola.iniciarSesion(ANA);
    await cola.encolar(formato('de-ana'));
    await cola.iniciarSesion(LUIS);
    await cola.encolar(formato('de-luis'));
    expect([...almacen.filas.values()].map((p) => p.dueno)).toEqual([LUIS]);
    await cola.iniciarSesion(LUIS);
    expect(almacen.filas.size).toBe(1);
    expect(await cola.dueno()).toBe(LUIS);
  });

  it('al salir no queda nada: ni pendientes ni dueño (no se puede encolar sin volver a entrar)', async () => {
    const { cola, almacen } = montar();
    await cola.iniciarSesion(ANA);
    await cola.encolar(formato('a'));
    await cola.encolar(peligros);
    await cola.cerrarSesion();
    expect(almacen.filas.size).toBe(0);
    expect(await cola.dueno()).toBeNull();
    expect(await cola.encolar(formato('b'))).toBeNull();
  });
});

describe('datos del recorrido', () => {
  const base = (datos: DatosSst): PendienteSst => ({
    id: 'id',
    ref: 'r',
    dueno: ANA,
    etiqueta: 'e',
    creado: 0,
    intentos: 0,
    proximoIntento: 0,
    datos,
  });

  it('cada tipo reconoce solo su propio "ya estaba"', () => {
    const respuestas = base({ tipo: 'respuestas', audiencia: 'trabajador', payload: { intentoId: 'i', respuestas: [] } });
    const completar = base({ tipo: 'completar', audiencia: 'trabajador', actividadId: 'a' });
    const error = (codigo: string) => ({ status: 409, codigo, mensaje: '' });
    expect(esDuplicadoSst(respuestas, error('intento_cerrado'))).toBe(true);
    expect(esDuplicadoSst(respuestas, error('formato_enviado'))).toBe(false);
    expect(esDuplicadoSst(completar, error('actividad_bloqueada'))).toBe(false);
    expect(esDuplicadoSst(respuestas, { status: 400, codigo: 'intento_cerrado', mensaje: '' })).toBe(false);
  });

  it('lo leído de IndexedDB se valida antes de usarlo', () => {
    expect(esPendienteSst(base({ tipo: 'completar', audiencia: 'trabajador', actividadId: 'a' }))).toBe(true);
    expect(esPendienteSst({ id: 'x', ref: 'r', dueno: ANA, datos: { tipo: 'otra-cosa' } })).toBe(false);
    expect(esPendienteSst(null)).toBe(false);
    expect(esPendienteSst('texto')).toBe(false);
  });
});

describe('aviso de lo rechazado', () => {
  it('muestra qué fue, el motivo del servidor y cómo quitarlo', async () => {
    const { cola } = montar([falla(400, 'datos_invalidos')]);
    await cola.iniciarSesion(ANA);
    await cola.encolar(formato('a'));
    await cola.procesar(ANA);
    const accion = () => {};
    const html = renderToStaticMarkup(
      createElement(Rechazados, {
        rechazados: await cola.pendientes(),
        quitar: accion,
        enviarAhora: accion,
        enviando: false,
        enLinea: true,
      }),
    );
    for (const texto of ['No se pudo enviar Formato a', 'mensaje datos_invalidos', 'Reintentar', 'Quitar']) expect(html).toContain(texto);
  });
});

describe('estado del indicador (reducirCola)', () => {
  it('marca la sesión vencida solo cuando la vuelta se cortó por 401', () => {
    const enviando = reducirCola(COLA_INICIAL, { tipo: 'enviando' });
    expect(enviando.enviando).toBe(true);
    const sinSesion = reducirCola(enviando, { tipo: 'procesado', resumen: { desenlaces: [], detenido: 'sin_sesion' } });
    expect(sinSesion).toMatchObject({ enviando: false, sinSesion: true });
    const conRed = reducirCola(sinSesion, { tipo: 'procesado', resumen: { desenlaces: [], detenido: null } });
    expect(conRed.sinSesion).toBe(false);
  });

  it('refleja la conexión y las pendientes leídas', () => {
    const sinRed = reducirCola(COLA_INICIAL, { tipo: 'conexion', enLinea: false });
    expect(sinRed.enLinea).toBe(false);
    const p = { id: 'id', ref: 'r', dueno: ANA, etiqueta: 'e', creado: 0, intentos: 0, proximoIntento: 0 } as const;
    const leidas = reducirCola(sinRed, {
      tipo: 'leidas',
      pendientes: [{ ...p, datos: { tipo: 'completar', audiencia: 'trabajador', actividadId: 'a' } }],
    });
    expect(leidas.pendientes).toHaveLength(1);
  });
});
