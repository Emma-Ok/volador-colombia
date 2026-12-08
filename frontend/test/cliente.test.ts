import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ESPERA_REINTENTO_MS, TIEMPO_LIMITE_MS, esBlob, interpretar, json, obtener, pedir } from '../src/core/api/cliente';
import { MENSAJES_CLIENTE, mensajeDeError } from '../src/core/api/mensajes';

const esPersona = (v: unknown): v is { nombre: string } =>
  typeof v === 'object' && v !== null && typeof (v as Record<string, unknown>)['nombre'] === 'string';

const respuesta = (status: number, cuerpo?: unknown) =>
  new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), { status, headers: { 'content-type': 'application/json' } });

/** `fetch` que no responde hasta que lo abortan (señal caída). */
function fetchColgado() {
  return vi.fn(
    (_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('abortado', 'AbortError')));
      }),
  );
}

let fetchFalso: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  fetchFalso = vi.fn();
  vi.stubGlobal('fetch', fetchFalso);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('cliente API: errores tipados', () => {
  it('éxito validado con la guarda; forma inesperada → respuesta_invalida con el estado', async () => {
    fetchFalso.mockResolvedValueOnce(respuesta(200, { nombre: 'Ana' })).mockResolvedValueOnce(respuesta(200, { otro: 1 }));
    expect(await obtener('/api/x', esPersona)).toEqual({ ok: true, data: { nombre: 'Ana' } });
    expect(await obtener('/api/x', esPersona)).toEqual({ ok: false, status: 200, codigo: 'respuesta_invalida', mensaje: '' });
    expect(fetchFalso.mock.calls[0]?.[1]).toMatchObject({ method: 'GET', credentials: 'same-origin' });
  });

  it('error del servidor → { status, codigo, mensaje }; cuerpo ilegible → respuesta_invalida', async () => {
    fetchFalso
      .mockResolvedValueOnce(respuesta(409, { codigo: 'cedula_duplicada', mensaje: 'Ya existe un trabajador con esa cédula.' }))
      .mockResolvedValueOnce(new Response('<html>', { status: 500 }));
    expect(await pedir('/api/x', json('POST', {}), esPersona)).toEqual({
      ok: false,
      status: 409,
      codigo: 'cedula_duplicada',
      mensaje: 'Ya existe un trabajador con esa cédula.',
    });
    expect(await pedir('/api/x', json('POST', {}), esPersona)).toEqual({
      ok: false,
      status: 500,
      codigo: 'respuesta_invalida',
      mensaje: '',
    });
  });

  it('sin red → status 0 sin_red; 204 con guarda null → ok sin datos', async () => {
    fetchFalso.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await pedir('/api/x', { method: 'POST' }, esPersona)).toEqual({ ok: false, status: 0, codigo: 'sin_red', mensaje: '' });
    expect(await pedir<void>('/api/x', { method: 'POST' }, null)).toEqual({ ok: true, data: undefined });
  });

  it('lee blobs (PDF) con su guarda y los errores siguen llegando como JSON', async () => {
    fetchFalso
      .mockResolvedValueOnce(new Response(new Blob(['%PDF']), { status: 200 }))
      .mockResolvedValueOnce(respuesta(400, { codigo: 'formato_invalido', mensaje: 'Revisa el campo «RH».' }));
    const pdf = await pedir('/api/x', json('POST', {}), esBlob, { leer: 'blob' });
    expect(pdf.ok && pdf.data instanceof Blob).toBe(true);
    expect(await pedir('/api/x', json('POST', {}), esBlob, { leer: 'blob' })).toMatchObject({ status: 400, codigo: 'formato_invalido' });
  });

  it('interpretar sirve igual a las subidas con XHR', () => {
    expect(interpretar(413, { codigo: 'archivo_demasiado_grande', mensaje: 'El archivo supera los 10 MB.' }, esPersona)).toMatchObject({
      ok: false,
      codigo: 'archivo_demasiado_grande',
    });
  });
});

describe('cliente API: tiempo límite, cancelación y reintento', () => {
  it('corta a los 20 s → tiempo_agotado (un POST no se reintenta)', async () => {
    const colgado = fetchColgado();
    vi.stubGlobal('fetch', colgado);
    const pendiente = pedir('/api/x', json('POST', {}), esPersona);
    await vi.advanceTimersByTimeAsync(TIEMPO_LIMITE_MS);
    expect(await pendiente).toEqual({ ok: false, status: 0, codigo: 'tiempo_agotado', mensaje: '' });
    expect(colgado).toHaveBeenCalledTimes(1);
  });

  it('la cancelación del llamador → cancelado, sin reintentos', async () => {
    const colgado = fetchColgado();
    vi.stubGlobal('fetch', colgado);
    const control = new AbortController();
    const pendiente = obtener('/api/x', esPersona, { signal: control.signal });
    control.abort();
    expect(await pendiente).toMatchObject({ ok: false, codigo: 'cancelado' });
    expect(colgado).toHaveBeenCalledTimes(1);
  });

  it('GET: reintenta 502/503/504 y la falta de red con espera creciente, hasta 2 veces', async () => {
    fetchFalso
      .mockResolvedValueOnce(respuesta(503))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(respuesta(200, { nombre: 'Ana' }));
    const pendiente = obtener('/api/x', esPersona);
    await vi.advanceTimersByTimeAsync(ESPERA_REINTENTO_MS[0]);
    expect(fetchFalso).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(ESPERA_REINTENTO_MS[1]);
    expect(await pendiente).toEqual({ ok: true, data: { nombre: 'Ana' } });
    expect(fetchFalso).toHaveBeenCalledTimes(3);
  });

  it('no reintenta un error de negocio (4xx) ni un POST, salvo que se pida', async () => {
    fetchFalso.mockResolvedValue(respuesta(503));
    expect(await pedir('/api/x', json('POST', {}), esPersona)).toMatchObject({ status: 503 });
    expect(fetchFalso).toHaveBeenCalledTimes(1);

    fetchFalso.mockReset().mockResolvedValue(respuesta(404, { codigo: 'no_encontrado', mensaje: 'Recurso no encontrado.' }));
    expect(await obtener('/api/x', esPersona)).toMatchObject({ status: 404 });
    expect(fetchFalso).toHaveBeenCalledTimes(1);

    fetchFalso
      .mockReset()
      .mockResolvedValueOnce(respuesta(502))
      .mockResolvedValueOnce(respuesta(200, { nombre: 'Ana' }));
    const pendiente = pedir('/api/x', json('POST', {}), esPersona, { reintentos: 1 });
    await vi.advanceTimersByTimeAsync(ESPERA_REINTENTO_MS[0]);
    expect(await pendiente).toMatchObject({ ok: true });
  });
});

describe('catálogo de mensajes por código', () => {
  const sinRed = { status: 0, codigo: 'sin_red', mensaje: '' };
  const delServidor = { status: 409, codigo: 'cedula_duplicada', mensaje: 'Ya existe un trabajador con esa cédula.' };

  it('el mensaje del servidor gana; sin respuesta, el respaldo de la pantalla', () => {
    expect(mensajeDeError(delServidor, { respaldo: 'Revisa tu conexión.' })).toBe(delServidor.mensaje);
    expect(mensajeDeError(sinRed, { respaldo: 'Revisa tu conexión.' })).toBe('Revisa tu conexión.');
    expect(mensajeDeError({ status: 500, codigo: 'respuesta_invalida', mensaje: '' }, { respaldo: 'Intenta de nuevo.' })).toBe(
      'Intenta de nuevo.',
    );
  });

  it('un texto propio de la pantalla para un código gana sobre todo; sin respaldo, el del catálogo', () => {
    expect(mensajeDeError({ status: 0, codigo: 'tiempo_agotado', mensaje: '' }, { porCodigo: { tiempo_agotado: 'Tardó mucho.' } })).toBe(
      'Tardó mucho.',
    );
    expect(mensajeDeError(sinRed)).toBe(MENSAJES_CLIENTE.sin_red);
    expect(mensajeDeError({ status: 0, codigo: 'otro', mensaje: '' })).toBe(MENSAJES_CLIENTE.respuesta_invalida);
  });
});
