import { readFileSync } from 'node:fs';
import { ACTIVIDADES_DOCUMENTO, AUTORIZACION_SALUD, CABECERA_METADATOS, MetadatosSoporteSchema, claseRiesgoRomana } from '@volador/shared';
import type {
  ConceptoMedico,
  ContratistaDetalle,
  ContratistasAdmin,
  DocumentosContratista,
  EnlaceFormato,
  ProgramaTrabajador,
} from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { createServices } from '../src/aplicacion/index.ts';
import { TITULOS_REQUISITO } from '../src/dominio/contenido.ts';
import {
  ADMIN,
  CEDULA_CONTRATISTA,
  CODIGO,
  CODIGO_OTP_VALIDO,
  CONFIG_PRUEBAS,
  CONTRATISTA,
  CTR_FORMATOS,
  CURSO_VISITANTES,
  EMPRESA,
  PROGRAMA_CONTRATISTAS,
  conDocumentos0036,
  crearRepositoriosEnMemoria,
  fechaDe,
  relojEn,
} from './fakes.ts';
import { aprobarDosis } from './fakesVacunas.ts';

/** Documentos de la 0036: afiliación ARL y concepto de aptitud médica (dato de salud). Hoy = 2026-12-06. */

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a]);
const CONSULTA = { id: '88888888-8888-4888-8888-888888888888', email: 'consulta@volador.test', nombre: 'Auditor' };
const ID = CONTRATISTA.id;
const ARL = { claseRiesgo: 3, fechaExpedicion: '2026-12-01' };
const APTITUD = {
  fechaExamen: '2026-11-20',
  tipoExamen: 'ingreso',
  concepto: 'apto',
  autorizacion: { version: AUTORIZACION_SALUD.version },
};

async function montar({ conNuevos = true } = {}) {
  const reloj = relojEn('2026-12-06T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  memoria.admins.push({ ...CONSULTA, empresaId: EMPRESA.id, rol: 'consulta' });
  const exigirNuevos = () => {
    const i = memoria.programas.findIndex((p) => p.id === PROGRAMA_CONTRATISTAS.id);
    const programa = memoria.programas[i];
    if (programa) memoria.programas[i] = conDocumentos0036(programa);
  };
  if (conNuevos) exigirNuevos();
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  const app = createApp(() => services);
  const pedir = (path: string, cookie: string, body?: unknown) =>
    app.request(
      path,
      body === undefined
        ? { headers: { cookie } }
        : { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) },
      ENV,
    );
  const cookieDe = (res: Response) => (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const admin = async (email: string) => {
    await pedir('/api/admin/login/solicitar', '', { email });
    return cookieDe(await pedir('/api/admin/login/verificar', '', { email, codigo: CODIGO_OTP_VALIDO }));
  };
  const sst = await admin(ADMIN.email);
  const consulta = await admin(CONSULTA.email);
  const persona = cookieDe(
    await pedir('/api/sst/login', '', {
      cedula: CEDULA_CONTRATISTA,
      fechaExpedicion: fechaDe(CEDULA_CONTRATISTA),
      codigoEmpresa: CODIGO,
    }),
  );
  const subir = (requisito: string, metadatos?: unknown, query = '') =>
    app.request(
      `/api/contratistas/documentos/${requisito}${query}`,
      {
        method: 'POST',
        headers: {
          cookie: persona,
          'content-type': 'application/pdf',
          ...(metadatos === undefined ? {} : { [CABECERA_METADATOS]: encodeURIComponent(JSON.stringify(metadatos)) }),
        },
        body: PDF,
      },
      ENV,
    );
  const revisar = (requisito: string, accion: string, body: unknown = {}) =>
    pedir(`/api/admin/contratistas/${ID}/requisitos/${requisito}/${accion}`, sst, body);
  const detalle = async (cookie = sst) => (await (await pedir(`/api/admin/contratistas/${ID}`, cookie)).json()) as ContratistaDetalle;
  const lista = async (cookie = sst) => (await (await pedir('/api/admin/contratistas', cookie)).json()) as ContratistasAdmin;
  const vistas = () => memoria.auditoria.filter((a) => a.accion === 'ver_documento_sensible');
  const avisos = () => memoria.notificaciones.bandeja.filter((n) => n.evento === 'aptitud_medica_restriccion');
  const archivoDe = (requisito: string) => memoria.archivosContratistas.filter((a) => a.requisito === requisito).at(-1);

  /** Todo lo que se pedía antes de la 0036, aprobado, y el certificado de ingreso emitido. */
  async function certificar() {
    await subir('cedula');
    await subir('seguridad_social', undefined, '?vigencia=2027-06-15');
    for (const n of [1, 2, 3]) await subir('vacuna_tetano', undefined, `?dosis=${n}&fecha=2020-01-0${n}`);
    await subir('vacuna_fiebre_amarilla', undefined, '?dosis=1&fecha=2019-05-05');
    for (const r of ['cedula', 'seguridad_social']) await revisar(r, 'aprobar');
    const vacunas = ['vacuna_tetano', 'vacuna_fiebre_amarilla'];
    await aprobarDosis((ruta, init) => app.request(ruta, init, ENV), memoria.archivosContratistas, vacunas, sst);
    await memoria.aprobarEvaluacion(ID, CURSO_VISITANTES.id);
    for (const f of CTR_FORMATOS) {
      await memoria.repos.formatos.crearRespuesta({
        trabajadorId: ID,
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
    return pedir(`/api/admin/contratistas/${ID}/certificado`, sst, {});
  }

  return {
    memoria,
    reloj,
    pedir,
    sst,
    consulta,
    persona,
    subir,
    revisar,
    detalle,
    lista,
    vistas,
    avisos,
    archivoDe,
    certificar,
    exigirNuevos,
  };
}

describe('etiquetas y orden', () => {
  it('los siete documentos, en el orden pedido', () => {
    expect(ACTIVIDADES_DOCUMENTO.map((r) => TITULOS_REQUISITO[r])).toEqual([
      'Cédula',
      'Seguridad social',
      'Certificado de afiliación ARL',
      'Concepto de aptitud médica laboral',
      'Entrega de EPP',
      'Inducción de tu empresa',
      'Esquema de vacunación',
    ]);
    expect([1, 2, 3, 4, 5].map(claseRiesgoRomana)).toEqual(['I', 'II', 'III', 'IV', 'V']);
  });

  it('la migración y el seed usan los mismos títulos y vigencias que el código', () => {
    const migracion = readFileSync(new URL('../../supabase/migrations/0036_documentos_contratista.sql', import.meta.url), 'utf8');
    const seed = readFileSync(new URL('../../supabase/seed.sql', import.meta.url), 'utf8');
    for (const sql of [migracion, seed]) {
      for (const r of ['arl_afiliacion', 'aptitud_medica'] as const) expect(sql).toContain(`'${TITULOS_REQUISITO[r]}'`);
    }
    expect(seed).not.toContain('Seguridad social / ARL');
    // Sin borrar tablas, columnas ni filas: solo se reemplazan listas de valores permitidos.
    expect(migracion.match(/^\s*(drop|delete|truncate)\b/gim)).toBeNull();
    expect([...migracion.matchAll(/ drop (\w+)/g)].every((m) => m[1] === 'constraint')).toBe(true);
  });

  it('un soporte antiguo de "Seguridad social / ARL" sigue en "Seguridad social"', async () => {
    const m = await montar({ conNuevos: false });
    await m.subir('seguridad_social', undefined, '?vigencia=2027-06-15');
    const { id } = m.archivoDe('seguridad_social') ?? {};
    m.exigirNuevos();
    const docs = (await (await m.pedir('/api/contratistas/documentos', m.persona)).json()) as DocumentosContratista;
    const de = (r: string) => docs.requisitos.find((x) => x.requisito === r);
    expect(de('seguridad_social')).toMatchObject({ estado: 'enviado', fechaVigencia: '2027-06-15', archivos: [{ id }] });
    expect(de('arl_afiliacion')).toMatchObject({ estado: 'pendiente', archivos: [], permiteNoPosee: false });
    expect(de('aptitud_medica')).toMatchObject({ estado: 'pendiente', archivos: [], permiteNoPosee: false });
  });
});

describe('certificado de afiliación ARL', () => {
  it.each([
    ['sin datos', undefined],
    ['sin clase de riesgo', { fechaExpedicion: '2026-12-01' }],
    ['clase 6', { ...ARL, claseRiesgo: 6 }],
    ['clase 0', { ...ARL, claseRiesgo: 0 }],
    ['sin fecha', { claseRiesgo: 3 }],
    ['fecha futura', { ...ARL, fechaExpedicion: '2026-12-07' }],
    ['fecha que no existe', { ...ARL, fechaExpedicion: '2026-02-30' }],
    ['vencido: más de 30 días', { ...ARL, fechaExpedicion: '2026-11-05' }],
  ])('%s → 400 y no guarda nada', async (_caso, metadatos) => {
    const m = await montar();
    expect((await m.subir('arl_afiliacion', metadatos)).status).toBe(400);
    expect(m.memoria.archivosContratistas).toEqual([]);
    expect(m.memoria.bucketContratistas.size).toBe(0);
  });

  it('una cabecera que no es JSON, o datos en un documento que no los lleva → 400', async () => {
    const m = await montar();
    expect((await m.subir('cedula', ARL)).status).toBe(400);
    expect(MetadatosSoporteSchema.safeParse({ requisito: 'cedula' }).success).toBe(false);
  });

  it('vence 30 días después de la expedición y la clase se ve en la ficha, la lista y el CSV, también para consulta', async () => {
    const m = await montar();
    expect((await m.subir('arl_afiliacion', ARL)).status).toBe(200);
    expect(m.memoria.requisitos).toMatchObject([{ requisito: 'arl_afiliacion', estado: 'enviado', fechaVigencia: '2026-12-31' }]);
    for (const cookie of [m.sst, m.consulta]) {
      const detalle = await m.detalle(cookie);
      expect(detalle.claseRiesgo).toBe(3);
      expect(detalle.requisitos.find((r) => r.requisito === 'arl_afiliacion')?.archivos[0]?.arl).toEqual(ARL);
      expect((await m.lista(cookie)).filas[0]?.claseRiesgo).toBe(3);
    }
    const csv = await (await m.pedir('/api/admin/exportar/contratistas.csv', m.consulta)).text();
    const [encabezado = '', fila = ''] = csv.trim().split(/\r?\n/);
    const separador = encabezado.includes(';') ? ';' : ',';
    expect(fila.split(separador)[encabezado.split(separador).indexOf('Clase de riesgo ARL')]).toBe('III');
  });
});

describe('concepto de aptitud médica (dato de salud)', () => {
  it.each([
    ['sin datos', undefined],
    ['sin autorización', { ...APTITUD, autorizacion: undefined }],
    ['autorización de otra versión del texto', { ...APTITUD, autorizacion: { version: '2020-01' } }],
    ['sin fecha del examen', { ...APTITUD, fechaExamen: undefined }],
    ['examen futuro', { ...APTITUD, fechaExamen: '2026-12-07' }],
    ['tipo desconocido', { ...APTITUD, tipoExamen: 'otro' }],
    ['concepto desconocido', { ...APTITUD, concepto: 'quizas' }],
    ['examen de hace más de un año', { ...APTITUD, fechaExamen: '2025-11-01' }],
  ])('%s → 400 y no guarda nada', async (_caso, metadatos) => {
    const m = await montar();
    expect((await m.subir('aptitud_medica', metadatos)).status).toBe(400);
    expect(m.memoria.archivosContratistas).toEqual([]);
  });

  it('guarda la autorización, va en su carpeta aparte y ninguna respuesta general trae el concepto', async () => {
    const m = await montar();
    const subida = await m.subir('aptitud_medica', { ...APTITUD, concepto: 'apto_con_recomendaciones' });
    expect(subida.status).toBe(200);
    expect(m.archivoDe('aptitud_medica')).toMatchObject({
      path: expect.stringMatching(new RegExp(`^sensibles/${EMPRESA.id}/${ID}/aptitud_medica-`)),
      metadatos: { autorizacion: { version: AUTORIZACION_SALUD.version, fecha: '2026-12-06T15:00:00.000Z' } },
    });
    expect(m.memoria.requisitos[0]?.fechaVigencia).toBe('2027-11-20');
    const cuerpos = [
      await subida.text(),
      JSON.stringify(await m.detalle(m.sst)),
      JSON.stringify(await m.detalle(m.consulta)),
      JSON.stringify(await m.lista(m.consulta)),
      await (await m.pedir('/api/admin/exportar/contratistas.csv', m.consulta)).text(),
    ];
    for (const cuerpo of cuerpos) expect(cuerpo).not.toMatch(/recomendaciones|no_apto|aplazado/i);
    expect(m.avisos()).toEqual([]);
  });

  it('consulta: 403 al ver el concepto o abrir el archivo, sin registro de vista, y solo el estado en la ficha', async () => {
    const m = await montar();
    await m.subir('aptitud_medica', APTITUD);
    await m.revisar('aptitud_medica', 'rechazar', { motivo: 'Trae la historia clínica' });
    const id = m.archivoDe('aptitud_medica')?.id;
    for (const accion of ['concepto', 'enlace']) {
      expect((await m.pedir(`/api/admin/contratistas/archivos/${id}/${accion}`, m.consulta, {})).status).toBe(403);
    }
    // El enlace firmado de otra persona no le sirve, ni el propio si deja de ser responsable SST.
    const enlace = (await (await m.pedir(`/api/admin/contratistas/archivos/${id}/enlace`, m.sst, {})).json()) as EnlaceFormato;
    expect((await m.pedir(enlace.url, m.consulta)).status).toBe(410);
    const responsable = m.memoria.admins.findIndex((a) => a.id === ADMIN.id);
    const cuenta = m.memoria.admins[responsable];
    if (!cuenta) throw new Error('sin responsable');
    m.memoria.admins[responsable] = { ...cuenta, rol: 'consulta' };
    expect((await m.pedir(enlace.url, m.sst)).status).toBe(403);
    expect(m.vistas()).toEqual([]);
    const ficha = (await m.detalle(m.consulta)).requisitos.find((r) => r.requisito === 'aptitud_medica');
    expect(ficha).toMatchObject({ estado: 'rechazado', archivos: [], rechazoMotivo: null });
    expect(JSON.stringify(m.memoria.auditoria)).not.toContain('historia clínica');
  });

  it('sst: cada vista del concepto y cada descarga dejan su fila, sin el contenido', async () => {
    const m = await montar();
    await m.subir('aptitud_medica', APTITUD);
    const id = m.archivoDe('aptitud_medica')?.id;
    const concepto = await m.pedir(`/api/admin/contratistas/archivos/${id}/concepto`, m.sst, {});
    expect(concepto.status).toBe(200);
    expect((await concepto.json()) as ConceptoMedico).toMatchObject({ concepto: 'apto', tipoExamen: 'ingreso', fechaExamen: '2026-11-20' });
    const enlace = (await (await m.pedir(`/api/admin/contratistas/archivos/${id}/enlace`, m.sst, {})).json()) as EnlaceFormato;
    expect(enlace.expiraEnSegundos).toBeLessThanOrEqual(300);
    expect((await m.pedir(enlace.url, m.sst)).status).toBe(200);
    const fila = {
      adminId: ADMIN.id,
      entidad: 'soporte_contratista',
      entidadId: id,
      detalle: { antes: null, despues: JSON.stringify({ requisito: 'aptitud_medica' }) },
    };
    expect(m.vistas()).toMatchObject([fila, fila]);
    // Un enlace vencido no abre nada ni deja fila.
    m.reloj.avanzar(301);
    expect((await m.pedir(enlace.url, m.sst)).status).toBe(410);
    expect(m.vistas()).toHaveLength(2);
  });

  it('un soporte que no es sensible se abre sin esa fila', async () => {
    const m = await montar();
    await m.subir('cedula');
    const id = m.archivoDe('cedula')?.id;
    const enlace = (await (await m.pedir(`/api/admin/contratistas/archivos/${id}/enlace`, m.sst, {})).json()) as EnlaceFormato;
    expect((await m.pedir(enlace.url, m.sst)).status).toBe(200);
    expect((await m.pedir(`/api/admin/contratistas/archivos/${id}/concepto`, m.sst, {})).status).toBe(404);
    expect(m.vistas()).toEqual([]);
  });

  it.each(['no_apto', 'aplazado'])('%s: no se puede aprobar y avisa una vez a SST, sin decir el concepto', async (concepto) => {
    const m = await montar();
    await m.subir('aptitud_medica', { ...APTITUD, concepto });
    const aprobar = await m.revisar('aptitud_medica', 'aprobar');
    expect([aprobar.status, ((await aprobar.json()) as { codigo: string }).codigo]).toEqual([409, 'aptitud_requiere_revision']);
    expect(m.memoria.requisitos[0]?.estado).toBe('enviado');
    expect(m.avisos()).toHaveLength(1);
    expect(m.avisos()[0]).toMatchObject({ adminId: ADMIN.id, enlace: `/admin/contratistas/${ID}` });
    expect(m.avisos()[0]?.mensaje).toContain('requiere revisión');
    expect(JSON.stringify(m.avisos())).not.toMatch(/no.?apto|aplazado/i);
    // Rechazado tampoco se aprueba; con un certificado nuevo sí.
    expect((await m.revisar('aptitud_medica', 'rechazar', { motivo: 'Falta la firma' })).status).toBe(200);
    expect((await m.revisar('aptitud_medica', 'aprobar')).status).toBe(409);
    await m.subir('aptitud_medica', APTITUD);
    expect((await m.revisar('aptitud_medica', 'aprobar')).status).toBe(200);
    expect(m.memoria.auditoria.at(-1)).toMatchObject({
      accion: 'requisito_aprobado',
      detalle: { requisito: 'aptitud_medica', antes: '{"estado":"enviado"}', despues: '{"estado":"aprobado"}' },
    });
  });
});

describe('vencimientos y certificado de ingreso', () => {
  it('los dos documentos entran a las alertas de vencimiento', async () => {
    const m = await montar();
    await m.subir('arl_afiliacion', { ...ARL, fechaExpedicion: '2026-11-15' });
    await m.subir('aptitud_medica', { ...APTITUD, fechaExamen: '2025-12-10' });
    expect((await m.lista()).alertas.map((a) => [a.tipo, a.venceEl, a.dias])).toEqual([
      ['aptitud_medica', '2026-12-10', 4],
      ['arl_afiliacion', '2026-12-15', 9],
    ]);
  });

  it('sin los dos documentos no se genera; con ellos, sí', async () => {
    const m = await montar();
    expect((await m.certificar()).status).toBe(409);
    expect((await m.detalle()).faltantes).toEqual(['Certificado de afiliación ARL', 'Concepto de aptitud médica laboral']);
    await m.subir('arl_afiliacion', ARL);
    await m.subir('aptitud_medica', APTITUD);
    for (const r of ['arl_afiliacion', 'aptitud_medica']) expect((await m.revisar(r, 'aprobar')).status).toBe(200);
    expect((await m.pedir(`/api/admin/contratistas/${ID}/certificado`, m.sst, {})).status).toBe(200);
    expect(await m.detalle()).toMatchObject({ estado: 'certificado', documentosPendientes: [] });
  });

  it('el certificado emitido antes no cambia: sigue vigente y la persona queda con documentos pendientes', async () => {
    const m = await montar({ conNuevos: false });
    expect((await m.certificar()).status).toBe(200);
    const antes = JSON.stringify(m.memoria.certificados);
    const codigo = m.memoria.certificados[0]?.codigo;
    m.exigirNuevos();
    const programa = (await (await m.pedir('/api/contratistas/programa', m.persona)).json()) as ProgramaTrabajador;
    expect(programa.estados.filter((e) => e.estado === 'pendiente')).toHaveLength(2);
    expect(await m.detalle()).toMatchObject({
      estado: 'certificado',
      certificado: { codigo, vigente: true },
      documentosPendientes: ['Certificado de afiliación ARL', 'Concepto de aptitud médica laboral'],
    });
    expect((await m.lista()).filas[0]).toMatchObject({ estado: 'certificado', documentosPendientes: 2 });
    // Generar de nuevo no emite otro ni archiva el actual.
    expect((await m.pedir(`/api/admin/contratistas/${ID}/certificado`, m.sst, {})).status).toBe(200);
    expect(JSON.stringify(m.memoria.certificados)).toBe(antes);
    expect(await (await m.pedir(`/api/publico/certificados/${codigo}`, '')).json()).toMatchObject({ valido: true });
  });
});
