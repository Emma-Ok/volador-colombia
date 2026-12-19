import { Hono } from 'hono';
import { requestId } from 'hono/request-id';
import { describe, expect, it } from 'vitest';
import { manejarError } from '../src/app.ts';
import { errores } from '../src/dominio/errores.ts';
import type { AppEnv } from '../src/env.ts';
import { FiltrosTrabajadoresSchema } from '@volador/shared';
import {
  AccionRequisitoSchema,
  RequisitoSchema,
  bandera,
  codigoCertificado,
  idDe,
  leerQuery,
  parametro,
  tokenEnlace,
} from '../src/http/validacion.ts';

/** App mínima con los ayudantes de validación de las rutas y el manejador real. */
function app() {
  return new Hono<AppEnv>()
    .use('*', requestId())
    .get('/trabajadores/:id', (c) => c.json({ id: idDe(c.req.param('id'), errores.trabajadorNoEncontrado) }))
    .get('/certificados/:codigo', (c) => c.json({ codigo: codigoCertificado(c.req.param('codigo')) }))
    .get('/requisitos/:requisito/:accion', (c) =>
      c.json({
        requisito: parametro(RequisitoSchema, c.req.param('requisito'), errores.requisitoNoEncontrado),
        accion: parametro(AccionRequisitoSchema, c.req.param('accion'), errores.requisitoNoEncontrado),
      }),
    )
    .get('/archivo', (c) => c.json({ token: tokenEnlace(c), vista: bandera(c, 'vista') }))
    .get('/lista', (c) => c.json(leerQuery(c, FiltrosTrabajadoresSchema)))
    .onError(manejarError);
}

async function pedir(ruta: string): Promise<[number, unknown]> {
  const res = await app().request(ruta);
  return [res.status, await res.json()];
}

describe('validación con zod de parámetros y query', () => {
  it('un id que no es UUID es un 404 del recurso, sin llegar al servicio', async () => {
    const [status, cuerpo] = await pedir('/trabajadores/123');
    expect(status).toBe(404);
    expect(cuerpo).toMatchObject({ codigo: 'trabajador_no_encontrado' });
    const id = '11111111-1111-4111-8111-111111111111';
    expect(await pedir(`/trabajadores/${id}`)).toEqual([200, { id }]);
  });

  it('el código del certificado se normaliza (minúsculas de un QR tecleado) y se valida su forma', async () => {
    expect(await pedir('/certificados/vc-2026-abcdefgh')).toEqual([200, { codigo: 'VC-2026-ABCDEFGH' }]);
    expect((await pedir('/certificados/VC-2026-ABCDEFG1'))[0]).toBe(404);
    // El consecutivo de la inducción (0040) también es un código válido; sin dígitos o con pocos, no.
    expect(await pedir('/certificados/ind-0003')).toEqual([200, { codigo: 'IND-0003' }]);
    expect((await pedir('/certificados/IND-12'))[0]).toBe(404);
  });

  it('requisito y acción de la URL: fuera del catálogo → 404 requisito_no_encontrado', async () => {
    expect(await pedir('/requisitos/cedula/aprobar')).toEqual([200, { requisito: 'cedula', accion: 'aprobar' }]);
    expect((await pedir('/requisitos/pasaporte/aprobar'))[1]).toMatchObject({ codigo: 'requisito_no_encontrado' });
    expect((await pedir('/requisitos/cedula/borrar'))[1]).toMatchObject({ codigo: 'requisito_no_encontrado' });
  });

  it('token del enlace y banderas de la query', async () => {
    expect(await pedir('/archivo?t=abc&vista=1')).toEqual([200, { token: 'abc', vista: true }]);
    expect(await pedir('/archivo?vista=si')).toEqual([200, { token: '', vista: false }]);
    expect(await pedir(`/archivo?t=${'x'.repeat(301)}`)).toEqual([
      410,
      { codigo: 'enlace_vencido', mensaje: 'El enlace venció. Vuelve a pedir la descarga desde el panel.' },
    ]);
  });

  it('query con esquema: inválida → 400 datos_invalidos', async () => {
    const [status, cuerpo] = await pedir(`/lista?buscar=${'a'.repeat(81)}`);
    expect(status).toBe(400);
    expect(cuerpo).toMatchObject({ codigo: 'datos_invalidos' });
  });
});
