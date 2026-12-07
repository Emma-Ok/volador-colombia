import { REGLAS_ADMIN, REGLAS_PROGRESO } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { sha256Hex } from '../src/lib/crypto.ts';
import { createServices } from '../src/aplicacion/index.ts';
import {
  ADMIN,
  CEDULA,
  CEDULA_OTRO,
  CODE_ENLACE_VALIDO,
  CODIGO,
  CODIGO_OTP_VALIDO,
  CONFIG_PRUEBAS,
  EMPRESA,
  FECHA,
  FECHA_OTRO,
  crearRepositoriosEnMemoria,
  relojEn,
  uuid,
} from './fakes.ts';

/**
 * Acceso v2: fecha de expedición como segundo factor del trabajador (hallazgo #2 de la auditoría) y enlace al
 * correo (PKCE) para el admin, con la misma sesión, límites y auditoría que el código.
 */

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const json = (body: unknown, extra: Record<string, string> = {}) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...extra },
  body: JSON.stringify(body),
});
const ip = (n: number) => ({ 'cf-connecting-ip': `203.0.113.${n}` });

function montar() {
  const reloj = relojEn('2026-12-06T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  let secuencia = 0;
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  const app = createApp(() => services);
  const request = (path: string, init?: RequestInit) => app.request(path, init, ENV);
  const login = (cuerpo: Record<string, unknown>, origen = ip(1)) =>
    request('/api/sst/login', json({ codigoEmpresa: CODIGO, ...cuerpo }, origen));
  return { ...memoria, reloj, request, login, siguienteUuid: () => uuid(9000 + ++secuencia) };
}

describe('login del trabajador: cédula + fecha de expedición', () => {
  it('fecha correcta → 200 con la cookie de sesión', async () => {
    const { login } = montar();
    const res = await login({ cedula: CEDULA, fechaExpedicion: FECHA });
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toMatch(/^sst_sesion=[\w-]{43};/);
  });

  it('fecha incorrecta, cédula inexistente y empresa equivocada → el MISMO 401 con el mismo cuerpo', async () => {
    const { login } = montar();
    const fechaMal = await login({ cedula: CEDULA, fechaExpedicion: FECHA_OTRO });
    const inexistente = await login({ cedula: '987654321', fechaExpedicion: FECHA });
    const empresaMal = await login({ cedula: CEDULA, fechaExpedicion: FECHA, codigoEmpresa: 'NOEXISTE' });
    const esperado = {
      error: { code: 'datos_no_coinciden', message: 'Los datos no coinciden. Revisa tu cédula y la fecha de expedición.' },
    };
    for (const res of [fechaMal, inexistente, empresaMal]) {
      expect(res.status).toBe(401);
      expect(res.headers.get('set-cookie')).toBeNull();
      expect(await res.json()).toEqual(esperado);
    }
  });

  it('sin fecha de expedición registrada → 403 con el aviso de contactar al responsable SST; ninguna fecha sirve', async () => {
    const { login, trabajadores } = montar();
    trabajadores.push({
      id: uuid(8001),
      empresaId: EMPRESA.id,
      nombre: 'Sin Fecha',
      cedula: '7770001',
      cargo: null,
      tipo: 'Trabajador',
      fechaExpedicion: null,
    });
    for (const fechaExpedicion of ['2000-01-01', FECHA]) {
      const res = await login({ cedula: '7770001', fechaExpedicion });
      expect(res.status).toBe(403);
      expect(res.headers.get('set-cookie')).toBeNull();
      const cuerpo = (await res.json()) as { error: { code: string; message: string } };
      expect(cuerpo.error.code).toBe('fecha_expedicion_pendiente');
      expect(cuerpo.error.message).toContain('responsable SST');
    }
  });

  it('valida la fecha: falta, no existe en el calendario o es futura → 400', async () => {
    const { login } = montar();
    for (const fechaExpedicion of [undefined, '', '2023-02-30', '15/03/2010', '2999-01-01', '1899-12-31']) {
      const res = await login({ cedula: CEDULA, fechaExpedicion });
      expect(res.status, String(fechaExpedicion)).toBe(400);
    }
  });

  it('límite por cédula: 5 fallos (desde cualquier IP) bloquean esa cédula 15 min, aun con la fecha correcta', async () => {
    const { login, reloj } = montar();
    for (let i = 0; i < REGLAS_PROGRESO.maxFallosLoginCedula; i++) {
      expect((await login({ cedula: CEDULA, fechaExpedicion: '2001-01-01' }, ip(10 + i))).status).toBe(401);
    }
    const bloqueada = await login({ cedula: CEDULA, fechaExpedicion: FECHA }, ip(99));
    expect(bloqueada.status).toBe(429);
    expect(bloqueada.headers.get('set-cookie')).toBeNull();
    // Otra cédula desde las mismas IP sigue entrando.
    expect((await login({ cedula: CEDULA_OTRO, fechaExpedicion: FECHA_OTRO }, ip(10))).status).toBe(200);
    // También cuentan las cédulas inexistentes (si no, el 429 delataría cuáles existen).
    for (let i = 0; i < REGLAS_PROGRESO.maxFallosLoginCedula; i++) {
      await login({ cedula: '55500099', fechaExpedicion: FECHA }, ip(30 + i));
    }
    expect((await login({ cedula: '55500099', fechaExpedicion: FECHA }, ip(98))).status).toBe(429);
    // Pasada la ventana, la cédula vuelve a entrar.
    reloj.avanzar(REGLAS_PROGRESO.ventanaLoginMinutos * 60 + 1);
    expect((await login({ cedula: CEDULA, fechaExpedicion: FECHA }, ip(99))).status).toBe(200);
  });

  it('login_eventos guarda la cédula enmascarada y un HMAC (no la cédula, ni su SHA-256, ni la fecha)', async () => {
    const { login, loginFallos } = montar();
    await login({ cedula: CEDULA, fechaExpedicion: '2001-01-01' });
    await login({ cedula: '987654321', fechaExpedicion: FECHA });
    expect(loginFallos.map((f) => [f.cedulaMascara, f.motivo])).toEqual([
      ['****6789', 'fecha_incorrecta'],
      ['****4321', 'no_coincide'],
    ]);
    const guardado = JSON.stringify(loginFallos);
    expect(guardado).not.toContain(CEDULA);
    expect(guardado).not.toContain('987654321');
    expect(guardado).not.toContain('2001-01-01');
    expect(loginFallos[0]?.cedulaHash).toMatch(/^[0-9a-f]{64}$/);
    // Con clave: no coincide con el SHA-256 simple (que se revierte con un diccionario de cédulas).
    expect(loginFallos[0]?.cedulaHash).not.toBe(await sha256Hex(CEDULA));
    expect(loginFallos[0]?.cedulaHash).not.toBe(await sha256Hex(`login-cedula:${CEDULA}`));
  });
});

describe('ingreso del admin por enlace al correo (PKCE)', () => {
  async function pedirEnlace(m: ReturnType<typeof montar>, email = ADMIN.email) {
    expect((await m.request('/api/admin/login/solicitar', json({ email }))).status).toBe(200);
    const enviado = m.enlacesEnviados.at(-1);
    if (!enviado) throw new Error('no se envió el enlace');
    const solicitud = new URL(enviado.redirectTo).searchParams.get('solicitud') ?? '';
    return { solicitud, enviado };
  }
  const confirmar = (m: ReturnType<typeof montar>, body: Record<string, unknown>) =>
    m.request('/api/admin/login/enlace', json(body));

  it('solicitar: el enlace vuelve SIEMPRE a la ruta fija del portal con el id de la solicitud; nada para quien no es admin', async () => {
    const m = montar();
    const { solicitud, enviado } = await pedirEnlace(m);
    expect(solicitud).toMatch(UUID);
    expect(enviado.redirectTo).toBe(`http://localhost:4321/admin/auth/confirmar?solicitud=${solicitud}`);
    expect(m.enlacesAdmin.get(solicitud)).toMatchObject({ email: ADMIN.email, codeVerifier: enviado.codeVerifier });

    const antes = m.enlacesEnviados.length;
    expect((await m.request('/api/admin/login/solicitar', json({ email: 'nadie@volador.test' }))).status).toBe(200);
    expect(m.enlacesEnviados.length).toBe(antes);
  });

  it('enlace válido → la misma cookie sst_admin que el código (8 h, Strict) y la bitácora registra el método', async () => {
    const m = montar();
    const { solicitud } = await pedirEnlace(m);
    const res = await confirmar(m, { solicitud, code: CODE_ENLACE_VALIDO });
    expect(res.status).toBe(200);
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toMatch(/^sst_admin=[\w-]{43};/);
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/Secure/);
    expect(setCookie).toMatch(/SameSite=Strict/);
    expect(setCookie).toMatch(/Max-Age=28800/);
    expect(await res.json()).toMatchObject({ email: ADMIN.email, empresaId: ADMIN.empresaId });
    const me = await m.request('/api/admin/me', { headers: { cookie: setCookie.split(';')[0] ?? '' } });
    expect(me.status).toBe(200);
    expect(m.auditoria.at(-1)).toMatchObject({ accion: 'login', adminId: ADMIN.id, detalle: { metodo: 'enlace' } });
    // La solicitud se borró: el verificador no queda en la base.
    expect(m.enlacesAdmin.has(solicitud)).toBe(false);
  });

  it('el código sigue funcionando y la bitácora lo distingue', async () => {
    const m = montar();
    await pedirEnlace(m);
    const res = await m.request('/api/admin/login/verificar', json({ email: ADMIN.email, codigo: CODIGO_OTP_VALIDO }));
    expect(res.status).toBe(200);
    expect(m.auditoria.at(-1)).toMatchObject({ accion: 'login', detalle: { metodo: 'codigo' } });
  });

  it('reutilizado → 401 enlace_invalido sin cookie (un solo uso)', async () => {
    const m = montar();
    const { solicitud } = await pedirEnlace(m);
    expect((await confirmar(m, { solicitud, code: CODE_ENLACE_VALIDO })).status).toBe(200);
    const otraVez = await confirmar(m, { solicitud, code: CODE_ENLACE_VALIDO });
    expect(otraVez.status).toBe(401);
    expect(otraVez.headers.get('set-cookie')).toBeNull();
    expect(((await otraVez.json()) as { error: { code: string } }).error.code).toBe('enlace_invalido');
  });

  it('vencido (más de 1 h) → 401 enlace_invalido', async () => {
    const m = montar();
    const { solicitud } = await pedirEnlace(m);
    m.reloj.avanzar(REGLAS_ADMIN.enlaceMinutos * 60 + 1);
    const res = await confirmar(m, { solicitud, code: CODE_ENLACE_VALIDO });
    expect(res.status).toBe(401);
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('code ajeno o solicitud desconocida → 401; el code fallido consume la solicitud y cuenta para el límite', async () => {
    const m = montar();
    const { solicitud } = await pedirEnlace(m);
    expect((await confirmar(m, { solicitud, code: 'ffffffff-0000-4000-8000-000000000000' })).status).toBe(401);
    expect(m.otpEventos.filter((e) => e.tipo === 'fallo' && e.email === ADMIN.email)).toHaveLength(1);
    // Ya no sirve ni con el code correcto.
    expect((await confirmar(m, { solicitud, code: CODE_ENLACE_VALIDO })).status).toBe(401);
    expect((await confirmar(m, { solicitud: m.siguienteUuid(), code: CODE_ENLACE_VALIDO })).status).toBe(401);
  });

  it('mismos límites que el código: con 5 fallos en 15 min, ni un enlace válido entra (429)', async () => {
    const m = montar();
    for (let i = 0; i < REGLAS_ADMIN.maxFallosCodigo; i++) {
      await m.request('/api/admin/login/verificar', json({ email: ADMIN.email, codigo: '111111' }));
    }
    const { solicitud } = await pedirEnlace(m);
    const res = await confirmar(m, { solicitud, code: CODE_ENLACE_VALIDO });
    expect(res.status).toBe(429);
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('redirect malicioso: ningún destino del cliente entra al enlace ni al canje (400) y la URL de retorno es fija', async () => {
    const m = montar();
    const intentos = [
      { email: ADMIN.email, redirectTo: 'https://evil.example/robar' },
      { email: ADMIN.email, emailRedirectTo: 'https://evil.example/robar' },
      { email: ADMIN.email, next: '//evil.example' },
    ];
    for (const cuerpo of intentos) {
      expect((await m.request('/api/admin/login/solicitar', json(cuerpo))).status).toBe(400);
    }
    expect(m.enlacesEnviados).toHaveLength(0);

    const { solicitud, enviado } = await pedirEnlace(m);
    expect(new URL(enviado.redirectTo).origin).toBe('http://localhost:4321');
    expect(new URL(enviado.redirectTo).pathname).toBe('/admin/auth/confirmar');
    for (const cuerpo of [
      { solicitud, code: CODE_ENLACE_VALIDO, next: 'https://evil.example' },
      { solicitud, code: CODE_ENLACE_VALIDO, redirectTo: '//evil.example' },
      { solicitud: 'https://evil.example', code: CODE_ENLACE_VALIDO },
      { solicitud, code: 'https://evil.example/?x=' },
    ]) {
      const res = await confirmar(m, cuerpo);
      expect(res.status).toBe(400);
      expect(res.headers.get('location')).toBeNull();
      expect(res.headers.get('set-cookie')).toBeNull();
    }
    // La solicitud sigue intacta: los cuerpos inválidos no la consumieron.
    expect((await confirmar(m, { solicitud, code: CODE_ENLACE_VALIDO })).status).toBe(200);
  });
});

describe('panel: fecha de expedición del trabajador', () => {
  async function admin(m: ReturnType<typeof montar>) {
    await m.request('/api/admin/login/solicitar', json({ email: ADMIN.email }));
    const res = await m.request('/api/admin/login/verificar', json({ email: ADMIN.email, codigo: CODIGO_OTP_VALIDO }));
    return { cookie: (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '' };
  }

  it('la lista marca a quien no la tiene (sin enviar la fecha), el resumen los cuenta y el CSV no la incluye', async () => {
    const m = montar();
    m.trabajadores.push({
      id: uuid(8002),
      empresaId: EMPRESA.id,
      nombre: 'Pendiente de Fecha',
      cedula: '7770002',
      cargo: null,
      tipo: 'Trabajador',
      fechaExpedicion: null,
    });
    const { cookie } = await admin(m);
    const lista = (await (await m.request('/api/admin/trabajadores', { headers: { cookie } })).json()) as {
      filas: { cedula: string; sinFechaExpedicion: boolean }[];
    };
    expect(lista.filas.find((f) => f.cedula === '7770002')?.sinFechaExpedicion).toBe(true);
    expect(lista.filas.find((f) => f.cedula === CEDULA)?.sinFechaExpedicion).toBe(false);
    expect(JSON.stringify(lista)).not.toContain(FECHA);

    const resumen = (await (await m.request('/api/admin/resumen', { headers: { cookie } })).json()) as { sinFechaExpedicion: number };
    expect(resumen.sinFechaExpedicion).toBe(1);

    const csv = await (await m.request('/api/admin/exportar/cumplimiento.csv', { headers: { cookie } })).text();
    expect(csv).not.toContain(FECHA);
    expect(csv).not.toContain(FECHA_OTRO);
    expect(csv.toLowerCase()).not.toContain('expedici');

    // El detalle sí la trae (formulario de edición) y se puede corregir.
    const editado = await m.request(`/api/admin/trabajadores/${uuid(8002)}`, {
      ...json({ fechaExpedicion: '2019-11-05' }, { cookie }),
      method: 'PATCH',
    });
    expect(await editado.json()).toMatchObject({ fechaExpedicion: '2019-11-05' });
    expect(JSON.stringify(m.auditoria.at(-1))).not.toContain('2019-11-05');
    expect(m.auditoria.at(-1)).toMatchObject({ accion: 'editar_trabajador', detalle: { campos: 'fechaExpedicion' } });
  });

  it('importación: columna opcional (aaaa-mm-dd o dd/mm/aaaa); vacía no borra la registrada; inválida es error de fila', async () => {
    const m = montar();
    const { cookie } = await admin(m);
    const csv = [
      'cedula;nombre;cargo;tipo;Fecha de expedición',
      `${CEDULA};Andrés Felipe Castañeda;;Trabajador;`,
      '7000010;Nueva Persona;;Trabajador;05/09/2012',
      '7000011;Otra Persona;;Contratista;2013-10-06',
      '7000012;Fecha Mala;;Trabajador;31/02/2012',
    ].join('\r\n');
    const res = await m.request('/api/admin/trabajadores/importar', json({ csv }, { cookie }));
    const resultado = (await res.json()) as { creados: number; actualizados: number; errores: { fila: number }[] };
    expect(resultado).toMatchObject({ creados: 2, actualizados: 1 });
    expect(resultado.errores.map((e) => e.fila)).toEqual([5]);
    expect(m.trabajadores.find((t) => t.cedula === CEDULA)?.fechaExpedicion).toBe(FECHA);
    expect(m.trabajadores.find((t) => t.cedula === '7000010')?.fechaExpedicion).toBe('2012-09-05');
    expect(m.trabajadores.find((t) => t.cedula === '7000011')?.fechaExpedicion).toBe('2013-10-06');
  });
});
