import type { CertificadoPublico, ContratistaDetalle, ContratistasAdmin, EnlaceFormato } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { combinarSemaforos, requisitoCumple } from '../src/dominio/contratistas.ts';
import { venceTras } from '../src/dominio/certificados.ts';
import type { CorreoService, MensajeCorreo } from '../src/puertos/correo.ts';
import { createServices } from '../src/aplicacion/index.ts';
import type { RequisitoRegistro } from '../src/puertos/contratistas.ts';
import {
  ADMIN,
  ADMIN_OTRA_EMPRESA,
  CEDULA_CONTRATISTA,
  CODIGO,
  CODIGO_OTP_VALIDO,
  CONFIG_PRUEBAS,
  CONTRATISTA,
  CTR_FORMATOS,
  CURSO_VISITANTES,
  EMPRESA,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  fechaDe,
  relojEn,
} from './fakes.ts';
import { aprobarDosis } from './fakesVacunas.ts';

/** Panel de contratistas (0014): semáforo, revisión de documentos, certificado de ingreso con vigencia y correo. */

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const CONSULTA = {
  id: '88888888-8888-4888-8888-888888888888',
  empresaId: EMPRESA.id,
  email: 'consulta@volador.test',
  nombre: 'Auditor',
  rol: 'consulta' as const,
};

const json = (body: unknown, cookie: string) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', cookie },
  body: JSON.stringify(body),
});

function montar(correo?: CorreoService) {
  const reloj = relojEn('2026-12-06T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora, ...(correo ? { correo } : {}) });
  const app = createApp(() => services);
  const request = (path: string, init?: RequestInit) => app.request(path, init, ENV);

  async function admin(email = ADMIN.email) {
    await request('/api/admin/login/solicitar', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const res = await request('/api/admin/login/verificar', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, codigo: CODIGO_OTP_VALIDO }),
    });
    return (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  }

  /** El contratista sube cédula, seguridad social (vence en 9 días), tétano; no tiene fiebre amarilla. */
  async function contratistaConDocumentos() {
    const login = await request('/api/sst/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cedula: CEDULA_CONTRATISTA, fechaExpedicion: fechaDe(CEDULA_CONTRATISTA), codigoEmpresa: CODIGO }),
    });
    const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    const subir = (requisito: string, query = '') =>
      request(`/api/contratistas/documentos/${requisito}${query}`, {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/pdf' },
        body: PDF,
      });
    await subir('cedula');
    await subir('seguridad_social', '?vigencia=2026-12-15');
    for (const n of [1, 2, 3]) await subir('vacuna_tetano', `?dosis=${n}&fecha=2020-01-0${n}`);
    await request('/api/contratistas/documentos/vacuna_fiebre_amarilla/no-posee', json({ motivo: 'Perdí el carné' }, cookie));
    return cookie;
  }

  /** Registra el envío de esos formatos digitales (por defecto, los 4 del programa). */
  async function enviarFormatos(codigos: readonly string[] = CTR_FORMATOS.map((f) => f.codigo)) {
    for (const f of CTR_FORMATOS.filter((x) => codigos.includes(x.codigo))) {
      await memoria.repos.formatos.crearRespuesta({
        trabajadorId: CONTRATISTA.id,
        formatoId: f.formatoId,
        datos: {},
        firmaPath: null,
        pdfPath: `x/${f.codigo}.pdf`,
        enviadoAt: reloj.ahora().toISOString(),
        ipHash: '0'.repeat(64),
        userAgent: null,
        hashSha256: 'a'.repeat(64),
      });
    }
  }

  return { reloj, memoria, services, request, admin, contratistaConDocumentos, enviarFormatos };
}

const ID = CONTRATISTA.id;
const accion = (requisito: string, a: string) => `/api/admin/contratistas/${ID}/requisitos/${requisito}/${a}`;

describe('reglas del semáforo', () => {
  const r = (estado: RequisitoRegistro['estado'], extra: Partial<RequisitoRegistro> = {}): RequisitoRegistro => ({
    trabajadorId: ID,
    requisito: 'cedula',
    estado,
    fechaVigencia: null,
    noPoseeMotivo: null,
    novedadAt: null,
    novedadAceptadaAt: null,
    rechazoMotivo: null,
    revisadoAt: null,
    enviadoAt: null,
    updatedAt: '2026-12-06T00:00:00Z',
    ...extra,
  });

  it('cumple: aprobado y vigente, o novedad aceptada', () => {
    expect(requisitoCumple(r('aprobado'), '2026-12-06')).toBe(true);
    expect(requisitoCumple(r('aprobado', { fechaVigencia: '2026-12-01' }), '2026-12-06')).toBe(false);
    expect(requisitoCumple(r('no_posee'), '2026-12-06')).toBe(false);
    expect(requisitoCumple(r('no_posee', { novedadAceptadaAt: '2026-12-06T00:00:00Z' }), '2026-12-06')).toBe(true);
    expect(requisitoCumple(r('enviado'), '2026-12-06')).toBe(false);
  });

  it('una celda con varias vacunas muestra lo que exige acción primero', () => {
    expect(combinarSemaforos(['ok', 'revision', 'alerta'])).toBe('alerta');
    expect(combinarSemaforos(['ok', 'revision', 'pendiente'])).toBe('pendiente');
    expect(combinarSemaforos(['ok', 'revision'])).toBe('revision');
    expect(combinarSemaforos(['ok', 'ok'])).toBe('ok');
  });

  it('vigencia: misma fecha N meses después, menos un día', () => {
    expect(venceTras('2026-12-06', 12)).toBe('2027-12-05');
    expect(venceTras('2026-12-06', 6)).toBe('2027-06-05');
    expect(venceTras('2026-01-31', 1)).toBe('2026-02-27');
  });
});

describe('API /api/admin/contratistas', () => {
  it('lista con KPIs, semáforo, novedades, alertas de vencimiento y filtros; solo contratistas de la empresa', async () => {
    const m = montar();
    await m.contratistaConDocumentos();
    const cookie = await m.admin();
    const res = await m.request('/api/admin/contratistas', { headers: { cookie } });
    expect(res.status).toBe(200);
    const lista = (await res.json()) as ContratistasAdmin;
    expect(lista.conPrograma).toBe(true);
    expect(lista.filas.map((f) => f.id)).toEqual([ID]);
    expect(lista.filas.some((f) => f.id === TRABAJADOR.id)).toBe(false);
    const [fila] = lista.filas;
    expect(fila).toMatchObject({ estado: 'en_revision', novedades: 1, seguridadSocialVence: '2026-12-15' });
    expect(fila?.formatos).toEqual({ enviados: 0, total: 4 });
    expect(fila?.semaforo).toMatchObject({
      formatos: 'pendiente',
      induccion: 'pendiente',
      cedula: 'revision',
      seguridad_social: 'revision',
      vacunas: 'alerta',
    });
    expect(lista.kpis).toMatchObject({ total: 1, enRevision: 1, conNovedades: 1, porVencer: 1, certificados: 0 });
    expect(lista.alertas).toEqual([
      { trabajadorId: ID, nombre: CONTRATISTA.nombre, tipo: 'seguridad_social', venceEl: '2026-12-15', dias: 9 },
    ]);

    const filtrar = async (q: string) =>
      ((await (await m.request(`/api/admin/contratistas?${q}`, { headers: { cookie } })).json()) as ContratistasAdmin).filas.length;
    expect(await filtrar('novedades=1')).toBe(1);
    expect(await filtrar('estado=listo')).toBe(0);
    expect(await filtrar(`q=${CEDULA_CONTRATISTA.slice(0, 4)}`)).toBe(1);
    expect((await m.request('/api/admin/contratistas?estado=otro', { headers: { cookie } })).status).toBe(400);

    // Otra empresa: no lo ve ni lo abre.
    const otra = await m.admin(ADMIN_OTRA_EMPRESA.email);
    const ajena = (await (await m.request('/api/admin/contratistas', { headers: { cookie: otra } })).json()) as ContratistasAdmin;
    expect(ajena.filas).toEqual([]);
    expect((await m.request(`/api/admin/contratistas/${ID}`, { headers: { cookie: otra } })).status).toBe(404);
    // Un trabajador no es un contratista.
    expect((await m.request(`/api/admin/contratistas/${TRABAJADOR.id}`, { headers: { cookie } })).status).toBe(404);
    expect((await m.request('/api/admin/contratistas')).status).toBe(401);
  });

  it('aprobar, rechazar con motivo y aceptar la novedad; todo queda en audit_log', async () => {
    const m = montar();
    const cookieContratista = await m.contratistaConDocumentos();
    const cookie = await m.admin();

    expect((await m.request(accion('cedula', 'rechazar'), json({ motivo: '' }, cookie))).status).toBe(400);
    expect((await m.request(accion('vacuna_fiebre_amarilla', 'aprobar'), json({}, cookie))).status).toBe(410); // se revisa por dosis
    expect((await m.request(accion('cedula', 'aceptar-novedad'), json({}, cookie))).status).toBe(409);
    expect((await m.request(accion('no_existe', 'aprobar'), json({}, cookie))).status).toBe(404);
    expect((await m.request(accion('cedula', 'borrar'), json({}, cookie))).status).toBe(404);

    const rechazo = await m.request(accion('cedula', 'rechazar'), json({ motivo: 'La foto está borrosa' }, cookie));
    expect(rechazo.status).toBe(200);
    expect(((await rechazo.json()) as ContratistaDetalle).requisitos.find((r) => r.requisito === 'cedula')).toMatchObject({
      estado: 'rechazado',
      rechazoMotivo: 'La foto está borrosa',
    });
    // El contratista lo ve rechazado con el motivo.
    const docs = (await (await m.request('/api/contratistas/documentos', { headers: { cookie: cookieContratista } })).json()) as {
      requisitos: { requisito: string; estado: string; rechazoMotivo: string | null }[];
    };
    expect(docs.requisitos.find((r) => r.requisito === 'cedula')).toMatchObject({
      estado: 'rechazado',
      rechazoMotivo: 'La foto está borrosa',
    });

    await m.request(accion('cedula', 'aprobar'), json({}, cookie));
    const detalle = (await (
      await m.request(accion('vacuna_fiebre_amarilla', 'aceptar-novedad'), json({}, cookie))
    ).json()) as ContratistaDetalle;
    expect(detalle.requisitos.find((r) => r.requisito === 'cedula')?.estado).toBe('aprobado');
    expect(detalle.requisitos.find((r) => r.requisito === 'vacuna_fiebre_amarilla')).toMatchObject({
      estado: 'no_posee',
      novedadAceptada: true,
    });

    const acciones = m.memoria.auditoria.map((a) => a.accion);
    expect(acciones).toEqual(expect.arrayContaining(['requisito_rechazado', 'requisito_aprobado', 'novedad_aceptada']));
  });

  it('archivo: enlace firmado de vida corta, atado al admin y a su empresa', async () => {
    const m = montar();
    await m.contratistaConDocumentos();
    const cookie = await m.admin();
    const [archivo] = m.memoria.archivosContratistas;
    const enlace = await m.request(`/api/admin/contratistas/archivos/${archivo?.id}/enlace`, json({}, cookie));
    expect(enlace.status).toBe(200);
    const { url, expiraEnSegundos } = (await enlace.json()) as EnlaceFormato;
    expect(expiraEnSegundos).toBe(60);
    const ok = await m.request(url, { headers: { cookie } });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toBe('application/pdf');
    expect(ok.headers.get('x-content-type-options')).toBe('nosniff');
    expect(m.memoria.auditoria.some((a) => a.accion === 'archivo_contratista_consultado')).toBe(true);

    const otra = await m.admin(ADMIN_OTRA_EMPRESA.email);
    expect((await m.request(url, { headers: { cookie: otra } })).status).toBe(410); // firmado para otro admin
    expect((await m.request(`/api/admin/contratistas/archivos/${archivo?.id}/enlace`, json({}, otra))).status).toBe(404);
    expect((await m.request(`${url.slice(0, -1)}0`, { headers: { cookie } })).status).toBe(410);
    m.reloj.avanzar(61);
    expect((await m.request(url, { headers: { cookie } })).status).toBe(410);
  });

  it('certificado de ingreso: solo con todo aprobado; vigencia configurable, QR verificable y vencimiento', async () => {
    const m = montar();
    await m.contratistaConDocumentos();
    const cookie = await m.admin();
    const generar = (body: unknown) => m.request(`/api/admin/contratistas/${ID}/certificado`, json(body, cookie));

    const antes = await generar({});
    expect(antes.status).toBe(409);
    expect(((await antes.json()) as { codigo: string }).codigo).toBe('requisitos_incompletos');

    await m.memoria.aprobarEvaluacion(ID, CURSO_VISITANTES.id);
    for (const r of ['cedula', 'seguridad_social']) await m.request(accion(r, 'aprobar'), json({}, cookie));
    await aprobarDosis(m.request, m.memoria.archivosContratistas, ['vacuna_tetano'], cookie);
    await m.enviarFormatos(['TH-FOR-011', 'SST-FOR-057']);
    const leer = async () =>
      (await (await m.request(`/api/admin/contratistas/${ID}`, { headers: { cookie } })).json()) as ContratistaDetalle;
    let detalle = await leer();
    expect(detalle.faltantes).toEqual(['Formato SST-FOR-065 sin enviar', 'Formato SST-FOR-106 sin enviar', 'Vacuna fiebre amarilla']);
    await m.request(accion('vacuna_fiebre_amarilla', 'aceptar-novedad'), json({}, cookie));

    // Documentos y evaluación al día, pero faltan dos formatos digitales: no se puede generar ni está "listo".
    detalle = await leer();
    expect(detalle.estado).not.toBe('listo');
    const sinFormatos = await generar({});
    expect(sinFormatos.status).toBe(409);
    expect(((await sinFormatos.json()) as { mensaje: string }).mensaje).toContain('2 requisitos');
    const parcial = (await (await m.request('/api/admin/contratistas', { headers: { cookie } })).json()) as ContratistasAdmin;
    expect(parcial.filas[0]).toMatchObject({ formatos: { enviados: 2, total: 4 }, semaforo: { formatos: 'pendiente' } });

    await m.enviarFormatos(['SST-FOR-065', 'SST-FOR-106']);
    detalle = await leer();
    expect(detalle).toMatchObject({ estado: 'listo', faltantes: [] });
    const listo = (await (await m.request('/api/admin/contratistas', { headers: { cookie } })).json()) as ContratistasAdmin;
    expect(listo.filas[0]).toMatchObject({ estado: 'listo', formatos: { enviados: 4, total: 4 }, semaforo: { formatos: 'ok' } });

    expect((await generar({ vigenciaMeses: 40 })).status).toBe(400);
    const res = await generar({ vigenciaMeses: 6 });
    expect(res.status).toBe(200);
    detalle = (await res.json()) as ContratistaDetalle;
    expect(detalle.estado).toBe('certificado');
    expect(detalle.certificado).toMatchObject({ fecha: '2026-12-06', venceEl: '2027-06-05', vigente: true, revocado: false });
    const codigo = detalle.certificado?.codigo ?? '';
    const [emitido] = m.memoria.certificados;
    expect(emitido?.datos).toMatchObject({ clase: 'ingreso_contratista', vence_el: '2027-06-05', cedula: CEDULA_CONTRATISTA });
    expect(m.memoria.auditoria.some((a) => a.accion === 'certificado_ingreso_generado')).toBe(true);
    // Idempotente.
    expect(((await (await generar({})).json()) as ContratistaDetalle).certificado?.codigo).toBe(codigo);
    expect(m.memoria.certificados).toHaveLength(1);

    const pdf = await m.request(`/api/admin/certificados/${codigo}/pdf`, { headers: { cookie } });
    expect(pdf.status).toBe(200);
    const publico = (await (await m.request(`/api/publico/certificados/${codigo}`)).json()) as CertificadoPublico;
    expect(publico).toMatchObject({ valido: true, venceEl: '2027-06-05', cedulaEnmascarada: `****${CEDULA_CONTRATISTA.slice(-4)}` });

    // Pasada la vigencia: no válido, estado "vencido" y sin alerta duplicada.
    m.reloj.avanzar(200 * 86_400);
    const vencido = (await (await m.request(`/api/publico/certificados/${codigo}`)).json()) as CertificadoPublico;
    expect(vencido.valido).toBe(false);
    const otraVez = await m.admin(); // la sesión del panel dura 8 h
    const lista = (await (await m.request('/api/admin/contratistas', { headers: { cookie: otraVez } })).json()) as ContratistasAdmin;
    expect(lista.filas[0]?.estado).toBe('vencido');
  });

  it('renovar: vencido o revocado se archiva (histórico) y se emite uno nuevo; vigente sigue idempotente', async () => {
    const m = montar();
    await m.contratistaConDocumentos();
    let cookie = await m.admin();
    await m.memoria.aprobarEvaluacion(ID, CURSO_VISITANTES.id);
    await m.enviarFormatos();
    for (const r of ['cedula', 'seguridad_social']) await m.request(accion(r, 'aprobar'), json({}, cookie));
    await aprobarDosis(m.request, m.memoria.archivosContratistas, ['vacuna_tetano'], cookie);
    await m.request(accion('vacuna_fiebre_amarilla', 'aceptar-novedad'), json({}, cookie));
    const generar = (c: string, body: unknown = {}) => m.request(`/api/admin/contratistas/${ID}/certificado`, json(body, c));
    const primero = ((await (await generar(cookie, { vigenciaMeses: 1 })).json()) as ContratistaDetalle).certificado?.codigo ?? '';
    // Vigente: idempotente, no archiva nada.
    expect(((await (await generar(cookie)).json()) as ContratistaDetalle).certificado?.codigo).toBe(primero);

    // Vencido (y la seguridad social también): no se renueva hasta que los documentos estén al día.
    m.reloj.avanzar(40 * 86_400); // 2027-01-15
    cookie = await m.admin();
    const vencido = (await (await m.request(`/api/admin/contratistas/${ID}`, { headers: { cookie } })).json()) as ContratistaDetalle;
    expect(vencido).toMatchObject({ estado: 'vencido', certificado: { codigo: primero, vigente: false } });
    expect(vencido.faltantes).toEqual(['Seguridad social']);
    expect((await generar(cookie)).status).toBe(409);
    expect(m.memoria.certificados.filter((c) => c.archivadoAt !== null)).toHaveLength(0);

    const i = m.memoria.requisitos.findIndex((r) => r.requisito === 'seguridad_social');
    const ss = m.memoria.requisitos[i];
    if (!ss) throw new Error('sin requisito');
    m.memoria.requisitos[i] = { ...ss, fechaVigencia: '2027-12-31' };
    const renovado = await generar(cookie, { vigenciaMeses: 12 });
    expect(renovado.status).toBe(200);
    const nuevo = ((await renovado.json()) as ContratistaDetalle).certificado;
    expect(nuevo).toMatchObject({ vigente: true, fecha: '2027-01-15', venceEl: '2028-01-14' });
    expect(nuevo?.codigo).not.toBe(primero);
    // Histórico: el anterior sigue en la tabla (archivado) y su código se verifica como no válido.
    expect(m.memoria.certificados.map((c) => [c.codigo, c.archivadoAt !== null])).toEqual([
      [primero, true],
      [nuevo?.codigo, false],
    ]);
    expect(((await (await m.request(`/api/publico/certificados/${primero}`)).json()) as CertificadoPublico).valido).toBe(false);
    expect(m.memoria.auditoria.find((a) => a.accion === 'certificado_ingreso_archivado')?.detalle).toMatchObject({
      codigo: primero,
      motivo: 'vencido',
    });
    expect(m.memoria.auditoria.at(-1)).toMatchObject({ accion: 'certificado_ingreso_generado', detalle: { renovacionDe: primero } });
    const lista = (await (await m.request('/api/admin/contratistas', { headers: { cookie } })).json()) as ContratistasAdmin;
    expect(lista.filas[0]).toMatchObject({ estado: 'certificado' });

    // Revocado: también se renueva.
    expect((await m.request(`/api/admin/certificados/${nuevo?.codigo}/revocar`, json({ motivo: 'Datos errados' }, cookie))).status).toBe(
      204,
    );
    const tercero = ((await (await generar(cookie)).json()) as ContratistaDetalle).certificado;
    expect(tercero).toMatchObject({ vigente: true, revocado: false });
    expect(m.memoria.certificados.filter((c) => c.archivadoAt === null).map((c) => c.codigo)).toEqual([tercero?.codigo]);
    expect(m.memoria.certificados).toHaveLength(3);
    expect(m.memoria.auditoria.filter((a) => a.accion === 'certificado_ingreso_archivado').at(-1)?.detalle).toMatchObject({
      motivo: 'revocado',
    });
  });

  it('alerta del certificado que vence en 15 días o menos', async () => {
    const m = montar();
    await m.contratistaConDocumentos();
    const cookie = await m.admin();
    await m.memoria.aprobarEvaluacion(ID, CURSO_VISITANTES.id);
    await m.enviarFormatos();
    for (const r of ['cedula']) await m.request(accion(r, 'aprobar'), json({}, cookie));
    await aprobarDosis(m.request, m.memoria.archivosContratistas, ['vacuna_tetano'], cookie);
    await m.request(accion('seguridad_social', 'aprobar'), json({}, cookie));
    await m.request(accion('vacuna_fiebre_amarilla', 'aceptar-novedad'), json({}, cookie));
    await m.request(`/api/admin/contratistas/${ID}/certificado`, json({ vigenciaMeses: 1 }, cookie)); // vence 2027-01-05
    m.reloj.avanzar(22 * 86_400); // 2026-12-28: faltan 8 días
    const otraVez = await m.admin(); // la sesión del panel dura 8 h
    const lista = (await (await m.request('/api/admin/contratistas', { headers: { cookie: otraVez } })).json()) as ContratistasAdmin;
    expect(lista.alertas.map((a) => [a.tipo, a.dias])).toEqual([
      ['seguridad_social', -13],
      ['certificado', 8],
    ]);
  });

  it('correo: sin proveedor queda deshabilitado; con proveedor adjunta el PDF y audita sin guardar los correos', async () => {
    const enviados: MensajeCorreo[] = [];
    const sinCorreo = montar();
    await sinCorreo.contratistaConDocumentos();
    const cookieSin = await sinCorreo.admin();
    expect(
      ((await (await sinCorreo.request(`/api/admin/contratistas/${ID}`, { headers: { cookie: cookieSin } })).json()) as ContratistaDetalle)
        .correoHabilitado,
    ).toBe(false);
    const negado = await sinCorreo.request(
      `/api/admin/contratistas/${ID}/certificado/enviar`,
      json({ correos: ['sst@empresa.co'] }, cookieSin),
    );
    expect(negado.status).toBe(409);
    expect(((await negado.json()) as { mensaje: string }).mensaje).toBe('Correo pendiente de configurar.');

    const m = montar({ habilitado: true, enviar: async (msg) => void enviados.push(msg) });
    await m.contratistaConDocumentos();
    const cookie = await m.admin();
    const enviar = (correos: unknown) => m.request(`/api/admin/contratistas/${ID}/certificado/enviar`, json({ correos }, cookie));
    expect((await enviar(['sst@empresa.co'])).status).toBe(409); // aún sin certificado
    await m.memoria.aprobarEvaluacion(ID, CURSO_VISITANTES.id);
    await m.enviarFormatos();
    for (const r of ['cedula', 'seguridad_social']) await m.request(accion(r, 'aprobar'), json({}, cookie));
    await aprobarDosis(m.request, m.memoria.archivosContratistas, ['vacuna_tetano'], cookie);
    await m.request(accion('vacuna_fiebre_amarilla', 'aceptar-novedad'), json({}, cookie));
    await m.request(`/api/admin/contratistas/${ID}/certificado`, json({}, cookie));

    expect((await enviar(['no-es-correo'])).status).toBe(400);
    expect((await enviar([])).status).toBe(400);
    const res = await enviar(['SST@Empresa.co', 'hse@cliente.com']);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ enviados: 2 });
    expect(enviados[0]?.para).toEqual(['sst@empresa.co', 'hse@cliente.com']);
    const adjunto = enviados[0]?.adjuntos?.[0]?.contenido;
    expect(new TextDecoder().decode(adjunto?.slice(0, 4))).toBe('%PDF');
    const registro = m.memoria.auditoria.find((a) => a.accion === 'certificado_ingreso_enviado');
    expect(registro?.detalle).toMatchObject({ destinatarios: 2, dominios: 'empresa.co, cliente.com' });
    expect(JSON.stringify(m.memoria.auditoria)).not.toContain('sst@empresa.co');
  });

  it('rol consulta: 403 en enlace, aprobar, rechazar, novedad, generar y enviar el certificado; cada negación auditada', async () => {
    const m = montar();
    await m.contratistaConDocumentos();
    m.memoria.admins.push(CONSULTA);
    const sst = await m.admin();
    const consulta = await m.admin(CONSULTA.email);
    const [archivo] = m.memoria.archivosContratistas;
    // Un enlace emitido al rol SST tampoco le sirve a consulta (va firmado para otro admin: 410 antes del rol).
    const { url } = (await (
      await m.request(`/api/admin/contratistas/archivos/${archivo?.id}/enlace`, json({}, sst))
    ).json()) as EnlaceFormato;
    expect((await m.request(url, { headers: { cookie: consulta } })).status).toBe(410);

    const intentos: readonly [string, RequestInit][] = [
      [`/api/admin/contratistas/archivos/${archivo?.id}/enlace`, json({}, consulta)],
      [accion('cedula', 'aprobar'), json({}, consulta)],
      [accion('cedula', 'rechazar'), json({ motivo: 'Borrosa' }, consulta)],
      [accion('vacuna_fiebre_amarilla', 'aceptar-novedad'), json({}, consulta)],
      [`/api/admin/contratistas/${ID}/certificado`, json({}, consulta)],
      [`/api/admin/contratistas/${ID}/certificado/enviar`, json({ correos: ['sst@empresa.co'] }, consulta)],
    ];
    for (const [ruta, init] of intentos) {
      const res = await m.request(ruta, init);
      expect(res.status).toBe(403);
      expect(((await res.json()) as { codigo: string }).codigo).toBe('solo_responsable_sst');
    }
    const negaciones = m.memoria.auditoria.filter((a) => a.accion === 'contratista_denegado');
    expect(negaciones.map((a) => (a.detalle as { accion: string }).accion)).toEqual([
      'enlace_archivo',
      'aprobar',
      'rechazar',
      'aceptar_novedad',
      'generar_certificado',
      'enviar_certificado',
    ]);
    expect(negaciones.every((a) => (a.detalle as { rol: string }).rol === 'consulta')).toBe(true);
    // Nada cambió y no se consultó ningún archivo.
    expect(m.memoria.auditoria.filter((a) => a.accion === 'archivo_contratista_consultado')).toHaveLength(1);
    const detalle = (await (
      await m.request(`/api/admin/contratistas/${ID}`, { headers: { cookie: consulta } })
    ).json()) as ContratistaDetalle;
    expect(detalle.requisitos.find((r) => r.requisito === 'cedula')?.estado).toBe('enviado');
    expect(m.memoria.certificados).toHaveLength(0);
  });

  it('rol consulta: un enlace propio emitido antes del cambio de rol tampoco descarga (403 auditado)', async () => {
    const m = montar();
    await m.contratistaConDocumentos();
    m.memoria.admins.push({ ...CONSULTA, rol: 'sst' });
    const cookie = await m.admin(CONSULTA.email);
    const [archivo] = m.memoria.archivosContratistas;
    const { url } = (await (
      await m.request(`/api/admin/contratistas/archivos/${archivo?.id}/enlace`, json({}, cookie))
    ).json()) as EnlaceFormato;
    const cuenta = m.memoria.admins.find((a) => a.email === CONSULTA.email);
    if (cuenta) cuenta.rol = 'consulta';
    expect((await m.request(url, { headers: { cookie } })).status).toBe(403);
    expect(m.memoria.auditoria.at(-1)).toMatchObject({
      accion: 'contratista_denegado',
      detalle: { accion: 'descargar_archivo', rol: 'consulta' },
    });
  });

  it('CSP de los soportes: el PDF se puede ver (sin sandbox); la imagen conserva la CSP estricta; nosniff siempre', async () => {
    const m = montar();
    const cookieContratista = await m.contratistaConDocumentos();
    await m.request('/api/contratistas/documentos/cedula', {
      method: 'POST',
      headers: { cookie: cookieContratista, 'content-type': 'image/png' },
      body: PNG,
    });
    const cookie = await m.admin();
    const pdf = m.memoria.archivosContratistas.find((a) => a.mime === 'application/pdf');
    const png = m.memoria.archivosContratistas.find((a) => a.mime === 'image/png');
    expect(pdf && png).toBeTruthy();
    const verAdmin = async (id: string | undefined) => {
      const { url } = (await (await m.request(`/api/admin/contratistas/archivos/${id}/enlace`, json({}, cookie))).json()) as EnlaceFormato;
      return m.request(url, { headers: { cookie } });
    };
    for (const res of [
      await verAdmin(pdf?.id),
      await m.request(`/api/contratistas/archivos/${pdf?.id}`, { headers: { cookie: cookieContratista } }),
    ]) {
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('application/pdf');
      expect(res.headers.get('content-disposition')).toMatch(/^inline;/);
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      const csp = res.headers.get('content-security-policy') ?? '';
      expect(csp).not.toContain('sandbox');
      expect(csp).not.toContain("default-src 'none'");
      expect(csp).not.toContain('object-src');
    }
    for (const res of [
      await verAdmin(png?.id),
      await m.request(`/api/contratistas/archivos/${png?.id}`, { headers: { cookie: cookieContratista } }),
    ]) {
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('image/png');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('content-security-policy')).toBe("default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
    }
  });

  it('exporta el CSV de contratistas (auditado)', async () => {
    const m = montar();
    await m.contratistaConDocumentos();
    const cookie = await m.admin();
    const res = await m.request('/api/admin/exportar/contratistas.csv', { headers: { cookie } });
    expect(res.status).toBe(200);
    const texto = await res.text();
    expect(texto).toContain('Empresa contratista');
    expect(texto).toContain(CONTRATISTA.nombre);
    expect(texto).toContain('En revisión');
    expect(texto).not.toContain(TRABAJADOR.nombre);
    expect(m.memoria.auditoria.some((a) => a.accion === 'exportar_contratistas')).toBe(true);
  });
});
