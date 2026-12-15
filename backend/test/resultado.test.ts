import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { createServices } from '../src/aplicacion/index.ts';
import { erroresContenido } from '../src/aplicacion/contenidoComun.ts';
import { prepararImportacion } from '../src/dominio/admin.ts';
import { validarSubida, reglaPorDefecto } from '../src/dominio/contratistas.ts';
import { ErrorConflicto, ErrorValidacion, errores } from '../src/dominio/errores.ts';
import { err, ok } from '../src/dominio/resultado.ts';
import { responderResultado } from '../src/http/respuestas.ts';
import type { AdminSesionActiva } from '../src/puertos/admin.ts';
import { ADMIN, CODIGO, CONFIG_PRUEBAS, EMPRESA, crearRepositoriosEnMemoria, desenvolver, relojEn } from './fakes.ts';

const FECHA = '2010-03-15';

const SST: AdminSesionActiva = {
  adminId: ADMIN.id,
  email: ADMIN.email,
  nombre: ADMIN.nombre,
  empresaId: EMPRESA.id,
  empresaNombre: EMPRESA.nombre,
  codigoEmpresa: CODIGO,
  rol: 'sst',
};

describe('Result<T, E> (errores esperados)', () => {
  it('ok y err construyen las dos ramas', () => {
    expect(ok(3)).toEqual({ ok: true, valor: 3 });
    const e = errores.cedulaDuplicada();
    expect(err(e)).toEqual({ ok: false, error: e });
  });

  it('responderResultado: el valor con su estado o el error con { codigo, mensaje }, sin lanzar', async () => {
    const app = new Hono();
    app.get('/bien', (c) => responderResultado(c, ok({ id: 'x' }), 201));
    app.get('/mal', (c) => responderResultado(c, err(erroresContenido.videoDuplicado())));
    const bien = await app.request('/bien');
    expect([bien.status, await bien.json()]).toEqual([201, { id: 'x' }]);
    const mal = await app.request('/mal');
    expect([mal.status, await mal.json()]).toEqual([409, { codigo: 'video_duplicado', mensaje: 'Ese Video ID ya está registrado.' }]);
  });

  it('los validadores del dominio devuelven el error en vez de lanzarlo', () => {
    const csv = prepararImportacion('');
    expect(csv.ok).toBe(false);
    if (!csv.ok) expect(csv.error).toBeInstanceOf(ErrorValidacion);
    expect(prepararImportacion(`cedula,nombre,tipo\n${'1,A,Trabajador\n'.repeat(2)}`)).toMatchObject({ ok: true });
    const vacuna = validarSubida(
      reglaPorDefecto('vacuna_tetano'),
      { query: { dosis: 1, fecha: '2030-01-01' }, metadatos: null },
      { hoy: '2026-12-07', iso: '2026-12-07T15:00:00.000Z' },
    );
    expect(vacuna).toMatchObject({ ok: false, error: { codigo: 'datos_documento_invalidos' } });
  });

  it('caso de uso con duplicado: crear un trabajador con una cédula existente devuelve ErrorConflicto', async () => {
    const reloj = relojEn('2026-12-05T10:00:00.000Z');
    const { repos } = crearRepositoriosEnMemoria(reloj.ahora);
    const services = createServices(repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
    const payload = { cedula: '55555555', nombre: 'Ana Pérez', cargo: null, tipo: 'Trabajador' as const, fechaExpedicion: FECHA };
    expect(desenvolver(await services.admin.crear(SST, payload)).cedula).toBe('55555555');
    const repetida = await services.admin.crear(SST, payload);
    expect(repetida.ok).toBe(false);
    if (!repetida.ok) {
      expect(repetida.error).toBeInstanceOf(ErrorConflicto);
      expect(repetida.error.codigo).toBe('cedula_duplicada');
    }
  });
});
