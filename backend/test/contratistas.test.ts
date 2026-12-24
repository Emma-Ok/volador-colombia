import { describe, expect, it } from 'vitest';
import { requisitoEditable } from '@volador/shared';
import type { DocumentosContratista, EsquemaFormato, ProgramaTrabajador, RequisitoEstado } from '@volador/shared';
import { createApp } from '../src/app.ts';
import { PERFIL_LABORAL_VACIO } from '../src/puertos/formatos.ts';
import type { PreguntaConOpciones } from '../src/puertos/evaluacion.ts';
import { tipoPorFirma } from '../src/dominio/contratistas.ts';
import { errores } from '../src/dominio/errores.ts';
import { puntuar } from '../src/dominio/evaluacion.ts';
import { calcularPrellenado } from '../src/dominio/formatos.ts';
import { createServices } from '../src/aplicacion/index.ts';
import {
  CEDULA,
  CEDULA_CONTRATISTA,
  CODIGO,
  CONFIG_PRUEBAS,
  CONTRATISTA,
  CTR,
  EMPRESA,
  OTRO_TRABAJADOR,
  crearRepositoriosEnMemoria,
  fechaDe,
  relojEn,
} from './fakes.ts';

/** Recorrido del contratista (0013): documentos con tipo por firma de bytes, vacunas por dosis y novedades. */

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0x25, 0x25, 0x45, 0x4f, 0x46]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
const EXE = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03]);

function montar() {
  const reloj = relojEn('2026-12-06T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  const app = createApp(() => services);
  const request = (path: string, init?: RequestInit) => app.request(path, init, ENV);
  async function login(cedula: string) {
    const res = await request('/api/sst/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cedula, fechaExpedicion: fechaDe(cedula), codigoEmpresa: CODIGO }),
    });
    return (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  }
  return { reloj, memoria, services, request, login };
}

type Montaje = ReturnType<typeof montar>;

function subir(m: Montaje, cookie: string, requisito: string, cuerpo: Uint8Array, tipo: string, query = '', clave?: string) {
  return m.request(`/api/contratistas/documentos/${requisito}${query}`, {
    method: 'POST',
    headers: {
      cookie,
      'content-type': tipo,
      'x-nombre-archivo': encodeURIComponent('mi cédula.pdf'),
      ...(clave === undefined ? {} : { 'idempotency-key': clave }),
    },
    body: cuerpo,
  });
}

const requisito = (d: DocumentosContratista, r: string): RequisitoEstado | undefined => d.requisitos.find((x) => x.requisito === r);

async function estadoActividad(m: Montaje, cookie: string, actividadId: string) {
  const programa = (await (await m.request('/api/contratistas/programa', { headers: { cookie } })).json()) as ProgramaTrabajador;
  return programa.estados.find((e) => e.actividadId === actividadId)?.estado;
}

describe('evaluación con puntaje por pregunta', () => {
  const preguntas: PreguntaConOpciones[] = [15, 14, 14, 15, 14, 14, 14].map((puntos, i) => ({
    id: `p${i}`,
    enunciado: `P${i}`,
    puntos,
    opciones: [],
  }));
  const calificar = (malas: readonly number[]) =>
    puntuar(
      preguntas,
      preguntas.map((p, i) => ({ preguntaId: p.id, correcta: !malas.includes(i) })),
      'puntaje',
      80,
    );

  it('suma los puntos de las correctas sobre 100', () => {
    expect(calificar([])).toEqual({ puntaje: 100, total: 100, aprobado: true, minimo: 80 });
    expect(calificar([1])).toEqual({ puntaje: 86, total: 100, aprobado: true, minimo: 80 });
    expect(calificar([1, 2])).toEqual({ puntaje: 72, total: 100, aprobado: false, minimo: 80 });
    expect(calificar([0])).toEqual({ puntaje: 85, total: 100, aprobado: true, minimo: 80 });
  });

  it('sin puntos configurados cuenta respuestas correctas (como antes de 0013)', () => {
    const simples = preguntas.map(({ puntos: _p, ...p }) => p);
    expect(
      puntuar(
        simples,
        simples.map((p, i) => ({ preguntaId: p.id, correcta: i < 5 })),
        'puntaje',
        5,
      ),
    ).toEqual({ puntaje: 5, total: 7, aprobado: true, minimo: 5 });
  });
});

describe('tipo de archivo por firma de bytes', () => {
  it('reconoce PDF, PNG y JPG; rechaza lo demás', () => {
    expect(tipoPorFirma(PDF)).toBe('application/pdf');
    expect(tipoPorFirma(PNG)).toBe('image/png');
    expect(tipoPorFirma(JPG)).toBe('image/jpeg');
    expect(tipoPorFirma(EXE)).toBeNull();
    expect(tipoPorFirma(new Uint8Array())).toBeNull();
  });
});

describe('API /api/contratistas/documentos', () => {
  it('lista los requisitos del programa en orden, todos pendientes', async () => {
    const m = montar();
    const cookie = await m.login(CEDULA_CONTRATISTA);
    const res = await m.request('/api/contratistas/documentos', { headers: { cookie } });
    expect(res.status).toBe(200);
    const docs = (await res.json()) as DocumentosContratista;
    expect(docs.requisitos.map((r) => r.requisito)).toEqual(['cedula', 'seguridad_social', 'vacuna_tetano', 'vacuna_fiebre_amarilla']);
    expect(docs.requisitos.every((r) => r.estado === 'pendiente')).toBe(true);
    expect(requisito(docs, 'vacuna_tetano')).toMatchObject({ vacuna: { estado: 'pendiente', dosis: { length: 3 } } });
  });

  it('sube la cédula (PDF): queda enviada, la actividad se completa y el archivo es privado del dueño', async () => {
    const m = montar();
    const cookie = await m.login(CEDULA_CONTRATISTA);
    const res = await subir(m, cookie, 'cedula', PDF, 'application/pdf');
    expect(res.status).toBe(200);
    const docs = (await res.json()) as DocumentosContratista;
    const cedula = requisito(docs, 'cedula');
    expect(cedula?.estado).toBe('enviado');
    expect(cedula?.archivos[0]).toMatchObject({ nombre: 'mi cédula.pdf', tipo: 'application/pdf', bytes: PDF.byteLength });
    expect(await estadoActividad(m, cookie, CTR.cedula)).toBe('completada');

    const [guardado] = m.memoria.archivosContratistas;
    expect(guardado?.path).toMatch(new RegExp(`^${EMPRESA.id}/${CONTRATISTA.id}/cedula-[0-9a-f]{32}\\.pdf$`));
    expect(guardado?.sha256).toMatch(/^[0-9a-f]{64}$/);

    const propio = await m.request(`/api/contratistas/archivos/${guardado?.id}`, { headers: { cookie } });
    expect(propio.status).toBe(200);
    expect(propio.headers.get('content-type')).toBe('application/pdf');
    expect(propio.headers.get('x-content-type-options')).toBe('nosniff');
    // Otra persona no lo puede abrir (IDOR): responde como si no existiera.
    const ajeno = m.services.contratistas.archivo(
      { trabajadorId: OTRO_TRABAJADOR.id, empresaId: EMPRESA.id, nombre: 'x', audiencia: 'contratista' },
      guardado?.id ?? '',
    );
    await expect(ajeno).rejects.toMatchObject({ status: 404 });
  });

  it('rechaza por contenido: tipo declarado distinto, ejecutables, otros Content-Type y archivos vacíos', async () => {
    const m = montar();
    const cookie = await m.login(CEDULA_CONTRATISTA);
    expect((await subir(m, cookie, 'cedula', PNG, 'application/pdf')).status).toBe(415); // PNG que dice ser PDF
    expect((await subir(m, cookie, 'cedula', EXE, 'application/pdf')).status).toBe(415);
    expect((await subir(m, cookie, 'cedula', PDF, 'text/plain')).status).toBe(415);
    expect((await subir(m, cookie, 'cedula', PDF, 'multipart/form-data; boundary=x')).status).toBe(415);
    expect((await subir(m, cookie, 'cedula', new Uint8Array(), 'application/pdf')).status).toBe(400);
    expect((await subir(m, cookie, 'no_existe', PDF, 'application/pdf')).status).toBe(404);
    expect(m.memoria.archivosContratistas).toHaveLength(0);
    // JPG y PNG reales sí.
    expect((await subir(m, cookie, 'cedula', JPG, 'image/jpeg')).status).toBe(200);
    expect((await subir(m, cookie, 'cedula', PNG, 'image/png')).status).toBe(200);
  });

  it('admite hasta 10 MB (por encima del límite general de 2 MB) y rechaza más', async () => {
    const m = montar();
    const cookie = await m.login(CEDULA_CONTRATISTA);
    const grande = new Uint8Array(3 * 1024 * 1024);
    grande.set(PDF);
    expect((await subir(m, cookie, 'cedula', grande, 'application/pdf')).status).toBe(200);
    const enorme = new Uint8Array(10 * 1024 * 1024 + 1);
    enorme.set(PDF);
    const res = await subir(m, cookie, 'cedula', enorme, 'application/pdf');
    expect(res.status).toBe(413);
  });

  it('seguridad social exige una vigencia futura y la guarda', async () => {
    const m = montar();
    const cookie = await m.login(CEDULA_CONTRATISTA);
    expect((await subir(m, cookie, 'seguridad_social', PDF, 'application/pdf')).status).toBe(400);
    expect((await subir(m, cookie, 'seguridad_social', PDF, 'application/pdf', '?vigencia=2026-11-30')).status).toBe(400);
    expect((await subir(m, cookie, 'seguridad_social', PDF, 'application/pdf', '?vigencia=2026-02-30')).status).toBe(400);
    const res = await subir(m, cookie, 'seguridad_social', PDF, 'application/pdf', '?vigencia=2027-06-30');
    expect(requisito((await res.json()) as DocumentosContratista, 'seguridad_social')).toMatchObject({
      estado: 'enviado',
      fechaVigencia: '2027-06-30',
    });
    // Un documento sin vigencia no la acepta.
    expect((await subir(m, cookie, 'cedula', PDF, 'application/pdf', '?vigencia=2027-06-30')).status).toBe(400);
  });

  it('vacunas: un carné y una fecha por dosis; "No poseo" crea una novedad', async () => {
    const m = montar();
    const cookie = await m.login(CEDULA_CONTRATISTA);
    const dosis = (vacuna: string, n: number, fecha = '2020-01-15') =>
      subir(m, cookie, vacuna, PDF, 'application/pdf', `?dosis=${n}&fecha=${fecha}`);

    expect((await subir(m, cookie, 'vacuna_tetano', PDF, 'application/pdf')).status).toBe(400); // sin dosis
    expect((await dosis('vacuna_tetano', 4)).status).toBe(400);
    expect((await dosis('vacuna_fiebre_amarilla', 2)).status).toBe(400); // solo 1 dosis
    expect((await dosis('vacuna_tetano', 1, '2027-01-01')).status).toBe(400); // fecha futura

    // Primera dosis de 2020: la segunda ya se le pasó.
    let docs = (await (await dosis('vacuna_tetano', 1)).json()) as DocumentosContratista;
    expect(requisito(docs, 'vacuna_tetano')).toMatchObject({ estado: 'pendiente', vacuna: { estado: 'atrasada' } });
    expect(await estadoActividad(m, cookie, CTR.vacunas)).toBe('en_progreso');

    await dosis('vacuna_tetano', 2);
    docs = (await (await dosis('vacuna_tetano', 3)).json()) as DocumentosContratista;
    expect(requisito(docs, 'vacuna_tetano')).toMatchObject({ estado: 'enviado', vacuna: { estado: 'por_revisar' } });
    expect(requisito(docs, 'vacuna_tetano')?.archivos.map((a) => a.dosis)).toEqual([3, 2, 1]);

    const noPosee = await m.request('/api/contratistas/documentos/vacuna_fiebre_amarilla/no-posee', {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ motivo: '  Perdí el carné  ' }),
    });
    expect(noPosee.status).toBe(200);
    docs = (await noPosee.json()) as DocumentosContratista;
    expect(requisito(docs, 'vacuna_fiebre_amarilla')).toMatchObject({
      estado: 'no_posee',
      noPoseeMotivo: 'Perdí el carné',
      novedadAceptada: false,
    });
    expect(m.memoria.requisitos.find((r) => r.requisito === 'vacuna_fiebre_amarilla')?.novedadAt).not.toBeNull();
    // Todas las vacunas con soporte o novedad: la actividad queda completa.
    expect(await estadoActividad(m, cookie, CTR.vacunas)).toBe('completada');
  });

  it('un documento aprobado ya no se cambia; uno rechazado se vuelve a subir y limpia el rechazo', async () => {
    const m = montar();
    const cookie = await m.login(CEDULA_CONTRATISTA);
    await subir(m, cookie, 'cedula', PDF, 'application/pdf');
    const i = m.memoria.requisitos.findIndex((r) => r.requisito === 'cedula');
    const actual = m.memoria.requisitos[i];
    if (!actual) throw new Error('sin requisito');
    m.memoria.requisitos[i] = { ...actual, estado: 'rechazado', rechazoMotivo: 'Ilegible' };
    expect(await estadoActividad(m, cookie, CTR.cedula)).toBe('en_progreso');
    let docs = (await (await m.request('/api/contratistas/documentos', { headers: { cookie } })).json()) as DocumentosContratista;
    expect(requisito(docs, 'cedula')).toMatchObject({ estado: 'rechazado', rechazoMotivo: 'Ilegible' });

    docs = (await (await subir(m, cookie, 'cedula', PNG, 'image/png')).json()) as DocumentosContratista;
    expect(requisito(docs, 'cedula')).toMatchObject({ estado: 'enviado', rechazoMotivo: null });
    expect(requisito(docs, 'cedula')?.archivos).toHaveLength(2); // el historial se conserva

    const j = m.memoria.requisitos.findIndex((r) => r.requisito === 'cedula');
    const enviado = m.memoria.requisitos[j];
    if (!enviado) throw new Error('sin requisito');
    m.memoria.requisitos[j] = { ...enviado, estado: 'aprobado' };
    expect((await subir(m, cookie, 'cedula', PDF, 'application/pdf')).status).toBe(409);
    const noPosee = await m.request('/api/contratistas/documentos/cedula/no-posee', {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: '{}',
    });
    expect(noPosee.status).toBe(409);
  });

  it('seguridad social aprobada: vigente no se cambia (409); vencida se renueva con un soporte nuevo', async () => {
    const m = montar();
    const cookie = await m.login(CEDULA_CONTRATISTA);
    await subir(m, cookie, 'seguridad_social', PDF, 'application/pdf', '?vigencia=2026-12-31');
    const i = m.memoria.requisitos.findIndex((r) => r.requisito === 'seguridad_social');
    const actual = m.memoria.requisitos[i];
    if (!actual) throw new Error('sin requisito');
    m.memoria.requisitos[i] = { ...actual, estado: 'aprobado' };
    expect((await subir(m, cookie, 'seguridad_social', PDF, 'application/pdf', '?vigencia=2027-06-30')).status).toBe(409);

    m.reloj.avanzar(30 * 86_400); // 2027-01-05: venció el 2026-12-31
    const login = await m.login(CEDULA_CONTRATISTA);
    const res = await subir(m, login, 'seguridad_social', PDF, 'application/pdf', '?vigencia=2027-06-30');
    expect(res.status).toBe(200);
    expect(requisito((await res.json()) as DocumentosContratista, 'seguridad_social')).toMatchObject({
      estado: 'enviado',
      fechaVigencia: '2027-06-30',
    });
  });

  it('Idempotency-Key: el reintento de una subida ya guardada no duplica el archivo (0022)', async () => {
    const m = montar();
    const cookie = await m.login(CEDULA_CONTRATISTA);
    const clave = '0b5d8f1e-3c4a-4e2b-9a7d-6f1c2e3d4a5b';
    const primera = await subir(m, cookie, 'cedula', PDF, 'application/pdf', '', clave);
    expect(primera.status).toBe(200);
    // La respuesta "se perdió": el celular reintenta con la misma clave (en mayúsculas también vale).
    const reintento = await subir(m, cookie, 'cedula', PDF, 'application/pdf', '', clave.toUpperCase());
    expect(reintento.status).toBe(200);
    expect(requisito((await reintento.json()) as DocumentosContratista, 'cedula')?.archivos).toHaveLength(1);
    expect(m.memoria.archivosContratistas).toHaveLength(1);
    expect(m.memoria.archivosContratistas[0]?.claveIdempotencia).toBe(clave);

    // Otra clave = otra subida; la misma clave en otro requisito o dosis es un error (409), sin guardar nada.
    expect((await subir(m, cookie, 'cedula', PDF, 'application/pdf', '', '1c6e9a2f-4d5b-4f3c-8b8e-7a2d3f4e5b6c')).status).toBe(200);
    const ajena = await subir(m, cookie, 'vacuna_tetano', PDF, 'application/pdf', '?dosis=1&fecha=2020-01-01', clave);
    expect(ajena.status).toBe(409);
    expect(((await ajena.json()) as { codigo: string }).codigo).toBe('clave_idempotencia_reutilizada');
    expect(m.memoria.archivosContratistas).toHaveLength(2);
    // Sin clave sigue funcionando (clientes anteriores); una clave que no es UUID, 400.
    expect((await subir(m, cookie, 'cedula', PDF, 'application/pdf')).status).toBe(200);
    expect((await subir(m, cookie, 'cedula', PDF, 'application/pdf', '', 'no-es-uuid')).status).toBe(400);
    expect(m.memoria.archivosContratistas).toHaveLength(3);
  });

  describe('subida a medias: el archivo se guardó y el requisito falló', () => {
    const CLAVE = '3e8abc41-6f7d-4b5e-8dad-9c4f5a6b7d8e';
    const enviar = (m: Montaje, cookie: string) =>
      subir(m, cookie, 'seguridad_social', PDF, 'application/pdf', '?vigencia=2027-06-30', CLAVE);

    /** Primera subida con la base caída justo después de registrar el archivo (500). */
    async function aMedias() {
      const m = montar();
      const cookie = await m.login(CEDULA_CONTRATISTA);
      const { contratistas } = m.memoria.repos;
      const { guardarRequisito } = contratistas;
      Object.assign(contratistas, {
        guardarRequisito: async () => {
          throw errores.baseDeDatos();
        },
      });
      expect((await enviar(m, cookie)).status).toBe(500);
      Object.assign(contratistas, { guardarRequisito });
      expect(m.memoria.archivosContratistas).toHaveLength(1);
      return { m, cookie };
    }

    it('el reintento con la misma clave completa el requisito sin duplicar el archivo', async () => {
      const { m, cookie } = await aMedias();
      m.reloj.avanzar(5 * 60);
      const reintento = await enviar(m, cookie);
      expect(reintento.status).toBe(200);
      const estado = requisito((await reintento.json()) as DocumentosContratista, 'seguridad_social');
      expect(estado).toMatchObject({ estado: 'enviado', fechaVigencia: '2027-06-30' });
      expect(estado?.archivos).toHaveLength(1);
      expect(m.memoria.archivosContratistas).toHaveLength(1);
      expect(m.memoria.bucketContratistas.size).toBe(1);
    });

    it('un reintento tardío no pisa lo que pasó después (rechazo del responsable SST)', async () => {
      const { m, cookie } = await aMedias();
      await enviar(m, cookie);
      m.reloj.avanzar(60);
      const rechazo = { estado: 'rechazado', rechazoMotivo: 'Borroso' } as const;
      const cuando = m.reloj.ahora().toISOString();
      await m.memoria.repos.contratistas.guardarRequisito(CONTRATISTA.id, 'seguridad_social', rechazo, cuando);
      const tarde = (await (await enviar(m, cookie)).json()) as DocumentosContratista;
      expect(requisito(tarde, 'seguridad_social')).toMatchObject({ estado: 'rechazado', rechazoMotivo: 'Borroso' });
    });
  });

  it('Idempotency-Key en carrera: si otro envío ya registró la clave, se descarta el objeto subido', async () => {
    const m = montar();
    const cookie = await m.login(CEDULA_CONTRATISTA);
    const clave = '2d7fab30-5e6c-4a4d-9c9f-8b3e4f5a6c7d';
    const [a, b] = await Promise.all([
      subir(m, cookie, 'cedula', PDF, 'application/pdf', '', clave),
      subir(m, cookie, 'cedula', PDF, 'application/pdf', '', clave),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(m.memoria.archivosContratistas).toHaveLength(1);
    expect(m.memoria.bucketContratistas.size).toBe(1);
  });

  it('regla común requisitoEditable: solo bloquea lo aprobado y vigente', () => {
    const hoy = '2027-01-05';
    expect(requisitoEditable('aprobado', null, hoy)).toBe(false);
    expect(requisitoEditable('aprobado', '2027-01-05', hoy)).toBe(false); // vence hoy: aún vigente
    expect(requisitoEditable('aprobado', '2027-01-04', hoy)).toBe(true);
    for (const estado of ['pendiente', 'enviado', 'no_posee', 'rechazado'] as const)
      expect(requisitoEditable(estado, null, hoy)).toBe(true);
  });

  it('IDOR: un trabajador no llama la API de documentos (403); sin sesión, 401', async () => {
    const m = montar();
    const cookie = await m.login(CEDULA);
    expect((await m.request('/api/contratistas/documentos', { headers: { cookie } })).status).toBe(403);
    expect((await subir(m, cookie, 'cedula', PDF, 'application/pdf')).status).toBe(403);
    expect((await m.request('/api/contratistas/documentos')).status).toBe(401);
    expect(m.memoria.archivosContratistas).toHaveLength(0);
  });
});

describe('formatos: prellenado de la empresa contratista', () => {
  const esquema: EsquemaFormato = {
    secciones: [
      {
        id: 's',
        titulo: 'S',
        campos: [
          { id: 'empresa', etiqueta: 'Empresa', tipo: 'texto', obligatorio: true, prellenarDesde: 'empresa_contratista' },
          { id: 'nit', etiqueta: 'NIT', tipo: 'texto', obligatorio: false, prellenarDesde: 'nit_contratista' },
        ],
      },
    ],
  };
  const perfil = {
    ...PERFIL_LABORAL_VACIO,
    nombre: 'Julián Ríos Mena',
    cedula: CEDULA_CONTRATISTA,
    empresa: EMPRESA.nombre,
    cargo: null,
    hoy: '2026-12-06',
  };

  it('con empresa contratista: la prellena y la bloquea', () => {
    const p = calcularPrellenado(esquema, {
      ...perfil,
      empresaContratista: { nombre: 'Perforaciones del Pacífico SAS', nit: '901.555.222-3' },
    });
    expect(p.valores).toMatchObject({ empresa: 'Perforaciones del Pacífico SAS', nit: '901.555.222-3' });
    expect(p.bloqueados).toEqual(expect.arrayContaining(['empresa', 'nit']));
  });

  it('sin empresa contratista: el contratista la diligencia', () => {
    const p = calcularPrellenado(esquema, { ...perfil, empresaContratista: null });
    expect(p.valores['empresa']).toBeUndefined();
    expect(p.bloqueados).not.toContain('empresa');
  });
});
