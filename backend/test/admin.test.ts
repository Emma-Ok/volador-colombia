import type { ImportacionResultado, ListaTrabajadores, ResumenAdmin, TrabajadorDetalle } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { celdaCsv, leerCsv } from '../src/lib/csv.ts';
import { prepararImportacion } from '../src/dominio/admin.ts';
import { columnaActividad } from '../src/dominio/cumplimientoCsv.ts';
import { actividadesEnOrden } from '../src/dominio/programa.ts';
import { createServices } from '../src/aplicacion/index.ts';
import {
  ACT,
  ADMIN,
  ADMIN_OTRA_EMPRESA,
  CATALOGO,
  CEDULA,
  CODIGO_OTP_VALIDO,
  CONTRATISTA,
  CONFIG_PRUEBAS,
  CURSO,
  CURSO_POLITICAS,
  OTRO_TRABAJADOR,
  PROGRAMA_CONTRATISTAS,
  TRABAJADOR,
  TRABAJADOR_OTRA_EMPRESA,
  crearRepositoriosEnMemoria,
  relojEn,
  FECHA,
  desenvolver,
} from './fakes.ts';

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };

const json = (body: unknown, cookie?: string, method = 'POST') => ({
  method,
  headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
  body: JSON.stringify(body),
});

function montar() {
  const reloj = relojEn('2026-12-05T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  const app = createApp(() => services);
  const request = (path: string, init?: RequestInit) => app.request(path, init, ENV);

  async function loginAdmin(email = ADMIN.email) {
    await request('/api/admin/login/solicitar', json({ email }));
    const res = await request('/api/admin/login/verificar', json({ email, codigo: CODIGO_OTP_VALIDO }));
    const setCookie = res.headers.get('set-cookie') ?? '';
    return { res, setCookie, cookie: setCookie.split(';')[0] ?? '' };
  }

  /**
   * Trabajador 1 con el programa completo: formatos firmados, videos vistos, evaluación aprobada y, al final, la
   * identificación de peligros (que es la que emite el certificado).
   */
  async function certificadoDelTrabajador(): Promise<string> {
    await memoria.aprobarEvaluacion(TRABAJADOR.id, CURSO.id);
    await memoria.completarVideo(TRABAJADOR.id, CURSO_POLITICAS.id);
    const login = await request('/api/sst/login', json({ cedula: CEDULA, fechaExpedicion: FECHA, codigoEmpresa: 'VOLADOR' }));
    const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    for (const id of [ACT.formato1, ACT.formato2]) await request(`/api/sst/actividades/${id}/completar`, json({}, cookie));
    const res = await request(
      `/api/sst/cursos/${CURSO.id}/peligros`,
      json(
        {
          cursoId: CURSO.id,
          area: 'Frente 3',
          actividad: 'Formaleta; "torre B"',
          items: [
            { peligroId: CATALOGO[0]?.id, nivelPercibido: 'alto', descripcion: '=HYPERLINK("x")' },
            { peligroId: CATALOGO[2]?.id, nivelPercibido: 'medio' },
          ],
        },
        cookie,
      ),
    );
    const body: unknown = await res.json();
    if (res.status !== 201 || typeof body !== 'object' || body === null || !('certificadoCodigo' in body)) {
      throw new Error(`no se emitió el certificado: ${res.status}`);
    }
    return String(body.certificadoCodigo);
  }

  return { ...memoria, reloj, request, loginAdmin, certificadoDelTrabajador };
}

describe('login del admin por código al correo', () => {
  it('solicitar responde igual exista o no el correo; solo se envía al admin activo', async () => {
    const { request, correosEnviados, otpEventos } = montar();
    const desconocido = await request('/api/admin/login/solicitar', json({ email: 'nadie@ejemplo.test' }));
    const conocido = await request('/api/admin/login/solicitar', json({ email: `  ${ADMIN.email.toUpperCase()} ` }));
    expect([desconocido.status, conocido.status]).toEqual([200, 200]);
    expect(await desconocido.json()).toEqual(await conocido.json());
    expect(correosEnviados).toEqual([ADMIN.email]);
    expect(otpEventos).toHaveLength(2);
  });

  it('código válido → cookie sst_admin httpOnly, Secure, SameSite=Lax, 24 h; inválido → 401 sin cookie', async () => {
    const { request, loginAdmin } = montar();
    const malo = await request('/api/admin/login/verificar', json({ email: ADMIN.email, codigo: '000000' }));
    expect(malo.status).toBe(401);
    expect(((await malo.json()) as { codigo: string }).codigo).toBe('codigo_invalido');
    expect(malo.headers.get('set-cookie')).toBeNull();

    const { res, setCookie, cookie } = await loginAdmin();
    expect(res.status).toBe(200);
    expect(setCookie).toMatch(/^sst_admin=[\w-]{43};/);
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/Secure/);
    expect(setCookie).toMatch(/SameSite=Lax/);
    expect(setCookie).toMatch(/Max-Age=86400/);
    const me = await request('/api/admin/me', { headers: { cookie } });
    expect(await me.json()).toMatchObject({
      email: ADMIN.email,
      codigoEmpresa: 'VOLADOR',
      urlAcceso: 'http://localhost:4321/sst/ingresar?empresa=VOLADOR',
    });

    const salida = await request('/api/admin/logout', { method: 'POST', headers: { cookie } });
    expect(salida.status).toBe(204);
    expect((await request('/api/admin/me', { headers: { cookie } })).status).toBe(401);
  });

  it('límite: 5 solicitudes por correo en 15 min (la 6.ª → 429); se libera al pasar la ventana', async () => {
    const { request, reloj } = montar();
    for (let i = 0; i < 5; i++) expect((await request('/api/admin/login/solicitar', json({ email: ADMIN.email }))).status).toBe(200);
    const bloqueada = await request('/api/admin/login/solicitar', json({ email: ADMIN.email }));
    expect(bloqueada.status).toBe(429);
    reloj.avanzar(15 * 60 + 1);
    expect((await request('/api/admin/login/solicitar', json({ email: ADMIN.email }))).status).toBe(200);
  });

  it('límite: 5 códigos fallidos bloquean la verificación aunque el 6.º sea correcto', async () => {
    const { request } = montar();
    for (let i = 0; i < 5; i++) {
      expect((await request('/api/admin/login/verificar', json({ email: ADMIN.email, codigo: '111111' }))).status).toBe(401);
    }
    const res = await request('/api/admin/login/verificar', json({ email: ADMIN.email, codigo: CODIGO_OTP_VALIDO }));
    expect(res.status).toBe(429);
  });
});

describe('API /api/admin', () => {
  it('un trabajador (cookie sst_sesion) no entra a /api/admin/* (403 solo_admin); sin sesión → 401', async () => {
    const { request } = montar();
    const login = await request('/api/sst/login', json({ cedula: CEDULA, fechaExpedicion: FECHA, codigoEmpresa: 'VOLADOR' }));
    const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    const rutas = [
      '/api/admin/me',
      '/api/admin/resumen',
      '/api/admin/trabajadores',
      `/api/admin/trabajadores/${TRABAJADOR.id}`,
      '/api/admin/exportar/cumplimiento.csv',
      '/api/admin/exportar/peligros.csv',
      '/api/admin/peligros',
      '/api/admin/qr-acceso.svg',
    ];
    for (const ruta of rutas) {
      expect((await request(ruta, { headers: { cookie } })).status, ruta).toBe(403);
      expect((await request(ruta)).status, ruta).toBe(401);
    }
    expect((await request(`/api/admin/trabajadores/${TRABAJADOR.id}/reiniciar`, json({}, cookie))).status).toBe(403);
    expect((await request('/api/admin/trabajadores', json({ cedula: '123', nombre: 'X', tipo: 'Trabajador' }, cookie))).status).toBe(403);
  });

  it('resumen y lista: solo la empresa del admin, con filtros y paginación', async () => {
    const { request, loginAdmin, certificadoDelTrabajador, completarVideo } = montar();
    await certificadoDelTrabajador();
    await completarVideo(OTRO_TRABAJADOR.id, CURSO.id);
    const { cookie } = await loginAdmin();
    const conCookie = { headers: { cookie } };

    const resumen = (await (await request('/api/admin/resumen', conCookie)).json()) as ResumenAdmin;
    // Separado por tipo; el contratista (sin iniciar) se mide con su propio programa.
    expect(resumen.porTipo.Trabajador).toMatchObject({
      personas: 2,
      completados: 1,
      enProgreso: 1,
      sinIniciar: 0,
      certificadosEmitidos: 1,
      porcentajeCumplimiento: 50,
    });
    expect(resumen.porTipo.Contratista).toMatchObject({ personas: 1, completados: 0, sinIniciar: 1, porcentajeCumplimiento: 0 });
    // Los totales son la suma (el porcentaje se recalcula: 1 de 3).
    expect(resumen).toMatchObject({ personas: 3, completados: 1, enProgreso: 1, sinIniciar: 1, porcentajeCumplimiento: 33.3 });
    expect(resumen.programaContratistas).toMatchObject({ id: PROGRAMA_CONTRATISTAS.id });
    expect(resumen.programa).toMatchObject({ nombre: 'Inducción SG-SST', proyecto: 'Proyecto Cobrasco' });
    expect(resumen.programa?.actividades).toBe(10);

    const lista = (await (await request('/api/admin/trabajadores', conCookie)).json()) as ListaTrabajadores;
    expect(lista.total).toBe(3);
    expect(lista.filas.map((f) => f.cedula)).not.toContain(TRABAJADOR_OTRA_EMPRESA.cedula);
    const andres = lista.filas.find((f) => f.id === TRABAJADOR.id);
    expect(andres).toMatchObject({
      estado: 'completado',
      actividadesCompletadas: 9,
      actividadesTotal: 10,
      peligros: true,
      mejorPuntaje: 10,
      totalPreguntas: 10,
      intentosUsados: 1,
    });

    const filtrada = (await (
      await request('/api/admin/trabajadores?estado=en_progreso&buscar=laura', conCookie)
    ).json()) as ListaTrabajadores;
    expect(filtrada.filas.map((f) => f.id)).toEqual([OTRO_TRABAJADOR.id]);
    const tipo = (await (await request('/api/admin/trabajadores?tipo=Trabajador&estado=invalido', conCookie)).json()) as ListaTrabajadores;
    expect(tipo.filas.map((f) => f.id)).toEqual([TRABAJADOR.id, OTRO_TRABAJADOR.id]);
    // 0025: la lista incluye a los contratistas; el filtro Tipo los separa.
    const contratistas = (await (await request('/api/admin/trabajadores?tipo=Contratista', conCookie)).json()) as ListaTrabajadores;
    expect(contratistas.filas.map((f) => f.id)).toEqual([CONTRATISTA.id]);
  });

  it('aislamiento: el admin de otra empresa recibe 404 en todo lo de esta empresa', async () => {
    const { request, loginAdmin, certificadoDelTrabajador, auditoria } = montar();
    const codigo = await certificadoDelTrabajador();
    const { cookie } = await loginAdmin(ADMIN_OTRA_EMPRESA.email);
    const conCookie = { headers: { cookie } };

    expect((await request(`/api/admin/trabajadores/${TRABAJADOR.id}`, conCookie)).status).toBe(404);
    expect((await request(`/api/admin/trabajadores/${TRABAJADOR.id}`, json({ nombre: 'Hackeado' }, cookie, 'PATCH'))).status).toBe(404);
    expect((await request(`/api/admin/trabajadores/${TRABAJADOR.id}/reiniciar`, json({}, cookie))).status).toBe(404);
    expect((await request(`/api/admin/certificados/${codigo}/revocar`, json({ motivo: 'Intento ajeno' }, cookie))).status).toBe(404);
    expect((await request(`/api/admin/certificados/${codigo}/pdf`, conCookie)).status).toBe(404);

    const lista = (await (await request('/api/admin/trabajadores', conCookie)).json()) as ListaTrabajadores;
    expect(lista.filas.map((f) => f.id)).toEqual([TRABAJADOR_OTRA_EMPRESA.id]);
    const resumen = (await (await request('/api/admin/resumen', conCookie)).json()) as ResumenAdmin;
    expect(resumen).toMatchObject({ personas: 1, completados: 0, programa: null, programaContratistas: null, curso: null });
    const cumplimiento = await (await request('/api/admin/exportar/cumplimiento.csv', conCookie)).text();
    expect(cumplimiento).not.toContain(TRABAJADOR.cedula);
    const peligros = await (await request('/api/admin/exportar/peligros.csv', conCookie)).text();
    expect(peligros).not.toContain(TRABAJADOR.cedula);
    expect(await (await request('/api/admin/peligros', conCookie)).json()).toMatchObject({ totalReportes: 0, reportes: [] });

    // Nada de lo anterior cambió datos ni dejó acciones en la bitácora (solo el login).
    expect(auditoria.map((a) => a.accion)).toEqual(['admin_login', 'exportar_cumplimiento', 'exportar_peligros']);
  });

  it('crear y editar: cédula única por empresa (409); la misma cédula sí existe en otra empresa', async () => {
    const { request, loginAdmin, auditoria } = montar();
    const { cookie } = await loginAdmin();
    // La fecha de expedición es obligatoria al crear.
    const sinFecha = await request(
      '/api/admin/trabajadores',
      json({ cedula: '1.111.222', nombre: 'Ana Ruiz', tipo: 'Contratista' }, cookie),
    );
    expect(sinFecha.status).toBe(400);
    const futura = await request(
      '/api/admin/trabajadores',
      json({ cedula: '1.111.222', nombre: 'Ana Ruiz', tipo: 'Contratista', fechaExpedicion: '2999-01-01' }, cookie),
    );
    expect(futura.status).toBe(400);
    const nuevo = await request(
      '/api/admin/trabajadores',
      json({ cedula: '1.111.222', nombre: 'Ana Ruiz', tipo: 'Contratista', fechaExpedicion: '2011-04-30' }, cookie),
    );
    expect(nuevo.status).toBe(201);
    expect(await nuevo.json()).toMatchObject({
      cedula: '1111222',
      nombre: 'Ana Ruiz',
      cargo: null,
      tipo: 'Contratista',
      fechaExpedicion: '2011-04-30',
    });
    // La bitácora no guarda la cédula completa ni la fecha de expedición.
    expect(auditoria.at(-1)).toMatchObject({ accion: 'crear_trabajador', detalle: { cedula: '****1222' } });
    expect(JSON.stringify(auditoria)).not.toContain('1111222');
    expect(JSON.stringify(auditoria)).not.toContain('2011-04-30');

    const duplicado = await request(
      '/api/admin/trabajadores',
      json({ cedula: CEDULA, nombre: 'Otro', tipo: 'Trabajador', fechaExpedicion: '2011-04-30' }, cookie),
    );
    expect(duplicado.status).toBe(409);
    const otraEmpresa = await request(
      '/api/admin/trabajadores',
      json({ cedula: TRABAJADOR_OTRA_EMPRESA.cedula, nombre: 'Mismo número', tipo: 'Trabajador', fechaExpedicion: '2011-04-30' }, cookie),
    );
    expect(otraEmpresa.status).toBe(201);

    const edicion = await request(`/api/admin/trabajadores/${OTRO_TRABAJADOR.id}`, json({ cargo: 'Maestra de obra' }, cookie, 'PATCH'));
    expect(await edicion.json()).toMatchObject({ id: OTRO_TRABAJADOR.id, cargo: 'Maestra de obra', nombre: OTRO_TRABAJADOR.nombre });
    const choque = await request(`/api/admin/trabajadores/${OTRO_TRABAJADOR.id}`, json({ cedula: CEDULA }, cookie, 'PATCH'));
    expect(choque.status).toBe(409);
    expect((await request(`/api/admin/trabajadores/${OTRO_TRABAJADOR.id}`, json({}, cookie, 'PATCH'))).status).toBe(400);
  });

  it('importar CSV: crea, actualiza y reporta errores con el número de fila', async () => {
    const { request, loginAdmin, trabajadores, auditoria } = montar();
    const { cookie } = await loginAdmin();
    const csv = [
      '﻿cédula;Nombre;Cargo;Tipo',
      `${CEDULA};Andrés Felipe Castañeda;Supervisor SST;trabajador`,
      '12AB;Sin cédula válida;;Trabajador',
      '7.000.001;"Pérez; María";Ayudante;CONTRATISTA',
    ].join('\r\n');
    const res = await request('/api/admin/trabajadores/importar', json({ csv }, cookie));
    expect(res.status).toBe(200);
    const resultado = (await res.json()) as ImportacionResultado;
    expect(resultado.creados).toBe(1);
    expect(resultado.actualizados).toBe(1);
    expect(resultado.errores).toEqual([{ fila: 3, cedula: '12AB', mensaje: expect.stringContaining('cédula') }]);
    expect(trabajadores.find((t) => t.cedula === '7000001')).toMatchObject({ nombre: 'Pérez; María', tipo: 'Contratista' });
    expect(trabajadores.find((t) => t.id === TRABAJADOR.id)?.cargo).toBe('Supervisor SST');
    expect(auditoria.at(-1)).toMatchObject({ accion: 'importar_trabajadores', detalle: { creados: 1, actualizados: 1, errores: 1 } });

    const sinEncabezado = await request('/api/admin/trabajadores/importar', json({ csv: '123456;Ana;;Trabajador' }, cookie));
    expect(sinEncabezado.status).toBe(400);
  });

  it('revocar: /api/publico muestra "revocado"; no se repite; el motivo es obligatorio; queda en la bitácora', async () => {
    const { request, loginAdmin, certificadoDelTrabajador, auditoria, certificados } = montar();
    const codigo = await certificadoDelTrabajador();
    const certificadoId = certificados.find((c) => c.codigo === codigo)?.id;
    const { cookie } = await loginAdmin();

    expect((await request(`/api/admin/certificados/${codigo}/revocar`, json({ motivo: 'no' }, cookie))).status).toBe(400);
    const revocado = await request(`/api/admin/certificados/${codigo}/revocar`, json({ motivo: 'Suplantación detectada' }, cookie));
    expect(revocado.status).toBe(204);
    expect((await request(`/api/admin/certificados/${codigo}/revocar`, json({ motivo: 'Otra vez' }, cookie))).status).toBe(409);

    const publico = await request(`/api/publico/certificados/${codigo}`);
    expect(await publico.json()).toMatchObject({ codigo, valido: false, revocadoFecha: '2026-12-05' });
    // La bitácora guarda el id del certificado, no su código.
    expect(auditoria.at(-1)).toMatchObject({
      accion: 'revocar_certificado',
      entidadId: certificadoId,
      detalle: { motivo: 'Suplantación detectada' },
    });
    expect(JSON.stringify(auditoria)).not.toContain(codigo);

    // El admin conserva el PDF (historial); el trabajador ya no lo descarga.
    const pdf = await request(`/api/admin/certificados/${codigo}/pdf`, { headers: { cookie } });
    expect([pdf.status, pdf.headers.get('content-type')]).toEqual([200, 'application/pdf']);
    const detalle = (await (
      await request(`/api/admin/trabajadores/${TRABAJADOR.id}`, { headers: { cookie } })
    ).json()) as TrabajadorDetalle;
    expect(detalle.estado).toBe('en_progreso');
    expect(detalle.certificado).toMatchObject({ revocado: true, revocadoMotivo: 'Suplantación detectada' });
  });

  it('reiniciar (reinducción): video en cero e intentos archivados; conserva certificado, formatos y peligros', async () => {
    const { request, loginAdmin, certificadoDelTrabajador, progresos, intentos } = montar();
    const codigo = await certificadoDelTrabajador();
    const { cookie } = await loginAdmin();
    const res = await request(`/api/admin/trabajadores/${TRABAJADOR.id}/reiniciar`, json({}, cookie));
    expect(res.status).toBe(200);
    const detalle = (await res.json()) as TrabajadorDetalle;
    expect(progresos.get(`${TRABAJADOR.id}:${CURSO.id}`)).toMatchObject({ porcentaje: 0, completadoAt: null });
    expect(intentos.every((i) => i.archivado)).toBe(true);
    expect(detalle.certificado?.codigo).toBe(codigo);
    expect(detalle.identificacion?.items).toHaveLength(2);
    expect(detalle.intentos.every((i) => i.archivado)).toBe(true);
    const estadoDe = (id: string) => detalle.actividades.find((a) => a.id === id)?.estado;
    expect([estadoDe(ACT.video), estadoDe(ACT.asistenciaVideo), estadoDe(ACT.evaluacion)]).toEqual(['pendiente', 'pendiente', 'pendiente']);
    expect([estadoDe(ACT.formato1), estadoDe(ACT.peligros), estadoDe(ACT.videoPoliticas)]).toEqual([
      'completada',
      'completada',
      'completada',
    ]);
    expect((await request(`/api/publico/certificados/${codigo}`)).status).toBe(200);
    // Exige JSON (defensa CSRF).
    expect((await request(`/api/admin/trabajadores/${TRABAJADOR.id}/reiniciar`, { method: 'POST', headers: { cookie } })).status).toBe(415);
  });

  it('exportaciones: CSV UTF-8 con BOM y separador ";" (Excel en español), sin fórmulas ejecutables', async () => {
    const { request, loginAdmin, certificadoDelTrabajador } = montar();
    const codigo = await certificadoDelTrabajador();
    const { cookie } = await loginAdmin();

    const cumplimiento = await request('/api/admin/exportar/cumplimiento.csv', { headers: { cookie } });
    expect(cumplimiento.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(cumplimiento.headers.get('content-disposition')).toBe('attachment; filename="cumplimiento-volador-2026-12-05.csv"');
    const bytes = new Uint8Array(await cumplimiento.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const texto = new TextDecoder().decode(bytes.slice(3));
    const [encabezado, ...lineas] = texto.trimEnd().split('\r\n');
    // Columnas de actividades por programa: primero las del de trabajadores, luego las del de contratistas.
    const deContratistas = actividadesEnOrden(PROGRAMA_CONTRATISTAS).map((a) => `Contratista · ${columnaActividad(a)}`);
    expect(encabezado?.split(';')).toEqual([
      'Cédula',
      'Nombre',
      'Cargo',
      'Tipo',
      'Empresa',
      'Fecha de registro',
      'Programa',
      'Audiencia',
      'Estado',
      'Actividades completadas',
      'Trabajador · SST-FOR-001 Formato 1',
      'Trabajador · SST-FOR-002 Formato 2',
      'Trabajador · Inducción',
      'Trabajador · Socialización de políticas',
      'Trabajador · Reporte de actos y condiciones inseguras',
      'Trabajador · Lectura opcional',
      'Trabajador · Evaluación de conocimientos SG-SST',
      'Trabajador · Asistencia – Inducción',
      'Trabajador · Asistencia – Políticas',
      'Trabajador · Asistencia – Actos y condiciones',
      ...deContratistas,
      '% video',
      'Intentos usados',
      'Mejor puntaje',
      'Identificación de peligros',
      'Código certificado',
      'Fecha certificado',
      'Vence el',
      'Certificado revocado',
    ]);
    // Separadas por tipo: los dos trabajadores y después el contratista.
    expect(lineas.map((l) => l.split(';')[3])).toEqual(['Trabajador', 'Trabajador', 'Contratista']);
    const andres = lineas.find((l) => l.startsWith(CEDULA));
    // Una columna por actividad de su programa: fecha de cumplimiento (Bogotá) o "Pendiente" (el enlace opcional);
    // las del otro programa, vacías. Empresa vacía (trabajador) y fecha de registro.
    expect(andres).toContain(
      `;Trabajador;;2026-01-10;Inducción SG-SST · Proyecto Cobrasco;trabajador;Completado;9/10;${'2026-12-05;'.repeat(5)}Pendiente;${'2026-12-05;'.repeat(4)}${';'.repeat(deContratistas.length)}100;1;10/10;Sí;${codigo};2026-12-05;2027-12-04;No`,
    );
    expect(lineas.find((l) => l.startsWith(OTRO_TRABAJADOR.cedula))).toContain(';Sin iniciar;0/10;Pendiente;');
    // El contratista: sus columnas son las de su programa (las del de trabajadores quedan vacías).
    const julian = lineas.find((l) => l.startsWith(CONTRATISTA.cedula));
    expect(julian).toContain(`;Contratista;;2026-01-10;${PROGRAMA_CONTRATISTAS.nombre}`);
    expect(julian).toContain(`;Sin iniciar;0/${deContratistas.length};${';'.repeat(10)}Pendiente;`);

    // `Response.text()` descarta el BOM al decodificar: se revisan los bytes.
    const bytesPeligros = new Uint8Array(await (await request('/api/admin/exportar/peligros.csv', { headers: { cookie } })).arrayBuffer());
    expect([...bytesPeligros.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const peligros = new TextDecoder().decode(bytesPeligros);
    const filas = leerCsv(peligros);
    expect(filas).toHaveLength(3);
    expect(filas[1]?.campos).toContain('Formaleta; "torre B"');
    // `=HYPERLINK(...)` sale como texto (prefijo '), no como fórmula.
    expect(filas.some((f) => f.campos.includes(`'=HYPERLINK("x")`))).toBe(true);
  });

  it('consolidado de peligros por categoría con nivel predominante y QR de acceso en SVG', async () => {
    const { request, loginAdmin, certificadoDelTrabajador } = montar();
    await certificadoDelTrabajador();
    const { cookie } = await loginAdmin();
    const consolidado = await (await request('/api/admin/peligros', { headers: { cookie } })).json();
    expect(consolidado).toMatchObject({
      totalReportes: 1,
      categorias: [
        { categoria: 'Físico', total: 1, peligros: [{ nombre: 'Ruido', conteo: 1, nivelPredominante: 'alto' }] },
        { categoria: 'Condiciones de seguridad', total: 1, peligros: [{ nombre: 'Trabajo en alturas', nivelPredominante: 'medio' }] },
      ],
      reportes: [{ trabajadorId: TRABAJADOR.id, area: 'Frente 3', peligros: 2, nivelMaximo: 'alto' }],
    });

    const qr = await request('/api/admin/qr-acceso.svg', { headers: { cookie } });
    expect(qr.headers.get('content-type')).toBe('image/svg+xml');
    expect(qr.headers.get('content-disposition')).toMatch(/^inline;/);
    expect(await qr.text()).toMatch(/^<svg [^>]*viewBox="0 0 \d+ \d+"/);
    const descarga = await request('/api/admin/qr-acceso.svg?descargar=1', { headers: { cookie } });
    expect(descarga.headers.get('content-disposition')).toBe('attachment; filename="qr-acceso-volador.svg"');
  });
});

describe('CSV', () => {
  it('lee BOM, separador ";" o ",", comillas con separador y saltos de línea, y omite líneas vacías', () => {
    const filas = leerCsv('﻿a,b\r\n"1,5","dice ""hola"""\n\n"línea\ndos",x\n');
    expect(filas).toEqual([
      { linea: 1, campos: ['a', 'b'] },
      { linea: 2, campos: ['1,5', 'dice "hola"'] },
      { linea: 4, campos: ['línea\ndos', 'x'] },
    ]);
    expect(leerCsv('a;b\n1;2')[1]?.campos).toEqual(['1', '2']);
  });

  it('escapa ";", comillas y fórmulas', () => {
    expect(celdaCsv('a;b')).toBe('"a;b"');
    expect(celdaCsv('di "x"')).toBe('"di ""x"""');
    expect(celdaCsv('=1+1')).toBe("'=1+1");
    expect(celdaCsv('-5')).toBe("'-5");
    expect(celdaCsv(true)).toBe('Sí');
    expect(celdaCsv(null)).toBe('');
  });

  it('importación: cédula repetida en el mismo archivo, tipo inválido y encabezado sin la columna tipo', () => {
    const { validas, errores } = desenvolver(
      prepararImportacion('cedula,nombre,cargo,tipo\n1234567,Ana,,Trabajador\n1234567,Ana B,,Trabajador\n7654321,Luis,,Visitante'),
    );
    expect(validas).toHaveLength(1);
    expect(errores).toEqual([
      { fila: 3, cedula: '1234567', mensaje: 'Cédula repetida (ya está en la fila 2).' },
      { fila: 4, cedula: '7654321', mensaje: 'El tipo debe ser Trabajador o Contratista.' },
    ]);
    expect(prepararImportacion('cedula,nombre\n1234567,Ana')).toMatchObject({ ok: false, error: { codigo: 'csv_encabezado' } });
  });
});

describe('gestor de contenido por HTTP (/api/admin/contenido)', () => {
  it('sin sesión 401; con sesión: borrador, pregunta inválida 400, válida 200 y respuestas sin caché', async () => {
    const m = montar();
    expect((await m.request('/api/admin/contenido/evaluaciones')).status).toBe(401);
    const { cookie } = await m.loginAdmin();
    const base = `/api/admin/contenido/evaluaciones/${CURSO.id}`;

    const lista = await m.request('/api/admin/contenido/evaluaciones', { headers: { cookie } });
    expect(lista.status).toBe(200);
    expect(lista.headers.get('cache-control')).toBe('no-store');

    expect((await m.request(`${base}/borrador`, json({}, cookie))).status).toBe(200);
    const sinClave = {
      tipo: 'unica',
      enunciado: 'Sin clave',
      califica: true,
      puntos: 1,
      opciones: [
        { texto: 'a', esCorrecta: false },
        { texto: 'b', esCorrecta: false },
      ],
    };
    expect((await m.request(`${base}/borrador/preguntas`, json(sinClave, cookie))).status).toBe(400);
    const conClave = {
      ...sinClave,
      opciones: [
        { texto: 'a', esCorrecta: true },
        { texto: 'b', esCorrecta: false },
      ],
    };
    const creada = await m.request(`${base}/borrador/preguntas`, json(conClave, cookie));
    expect(creada.status).toBe(200);

    const vista = await m.request(`${base}/borrador/vista-previa`, { headers: { cookie } });
    expect(await vista.text()).not.toMatch(/correcta/i);
    const borrar = await m.request(`${base}/borrador`, { method: 'DELETE', headers: { cookie } });
    expect(borrar.status).toBe(200);
    // Otra empresa no ve el curso.
    const otra = await m.loginAdmin(ADMIN_OTRA_EMPRESA.email);
    expect((await m.request(base, { headers: { cookie: otra.cookie } })).status).toBe(404);
  });
});
