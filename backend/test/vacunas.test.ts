import {
  ConfigVacunas,
  calcularVacuna,
  type BandejaAvisos,
  type ContratistaDetalle,
  type ContratistasAdmin,
  type DocumentosContratista,
  type DosisCargada,
  type RevisionDosis,
} from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { createServices } from '../src/aplicacion/index.ts';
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
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  fechaDe,
  relojEn,
} from './fakes.ts';

/** Vacunas por dosis (0037): cálculo del estado, revisión de cada dosis, avisos de atraso y esquema de la empresa. */

const TETANO = { vacuna: 'vacuna_tetano', diasDesdeAnterior: [null, 28, 180] };
const A = { d1: 'a1', d2: 'a2', d3: 'a3', d1Nueva: 'a1-bis' };
const carga = (archivoId: string, dosis: number, fechaAplicacion: string | null, subidoAt = '2026-12-01T10:00:00Z'): DosisCargada => ({
  archivoId,
  dosis,
  fechaAplicacion,
  subidoAt,
});
const aprobada = (archivoId: string): RevisionDosis => ({ archivoId, estado: 'aprobada', motivo: null });
const rechazada = (archivoId: string, motivo: string): RevisionDosis => ({ archivoId, estado: 'rechazada', motivo });
/** Mediodía en Bogotá. */
const dia = (fecha: string) => new Date(`${fecha}T17:00:00Z`);
const estados = (v: ReturnType<typeof calcularVacuna>) => [v.estado, ...v.dosis.map((d) => d.estado)];

describe('calcularVacuna', () => {
  it('solo la dosis 1 aprobada: al día, con la fecha desde la que le toca la 2', () => {
    const v = calcularVacuna(TETANO, [carga(A.d1, 1, '2026-12-05')], [aprobada(A.d1)], dia('2026-12-15'), 30);
    expect(estados(v)).toEqual(['al_dia', 'aprobada', 'programada', 'programada']);
    // La tercera depende de cuándo se ponga la segunda.
    expect(v.dosis.map((d) => d.fechaEstimada)).toEqual([null, '2027-01-02', null]);
  });

  it('el último día del margen sigue programada; al día siguiente, atrasada (en la fecha de Bogotá)', () => {
    const al = (momento: Date) => calcularVacuna(TETANO, [carga(A.d1, 1, '2026-12-05')], [aprobada(A.d1)], momento, 30);
    expect(estados(al(dia('2027-02-01')))).toEqual(['al_dia', 'aprobada', 'programada', 'programada']);
    expect(estados(al(dia('2027-02-02')))).toEqual(['atrasada', 'aprobada', 'atrasada', 'programada']);
    // 2 de febrero en UTC, todavía 1 de febrero en Bogotá.
    expect(al(new Date('2027-02-02T04:59:00Z')).estado).toBe('al_dia');
    expect(al(new Date('2027-02-02T05:00:00Z')).estado).toBe('atrasada');
  });

  it('rechazada hasta que la recarga: el archivo nuevo queda por revisar', () => {
    const cargas = [carga(A.d1, 1, '2026-12-05')];
    const revisiones = [rechazada(A.d1, 'No se lee la fecha')];
    const antes = calcularVacuna(TETANO, cargas, revisiones, dia('2026-12-15'), 30);
    expect(estados(antes)[0]).toBe('rechazada');
    expect(antes.dosis[0]?.motivo).toBe('No se lee la fecha');
    const nueva = carga(A.d1Nueva, 1, '2026-12-05', '2026-12-14T10:00:00Z');
    const despues = calcularVacuna(TETANO, [...cargas, nueva], revisiones, dia('2026-12-15'), 30);
    expect(despues.estado).toBe('por_revisar');
    expect(despues.dosis[0]).toMatchObject({ archivoId: A.d1Nueva, estado: 'por_revisar', motivo: null });
  });

  it('advierte sin bloquear: intervalo corto, fechas fuera de orden y fecha futura', () => {
    const avisos = (fecha2: string) =>
      calcularVacuna(TETANO, [carga(A.d1, 1, '2026-11-01'), carga(A.d2, 2, fecha2)], [], dia('2026-12-15'), 30).dosis[1]?.advertencias;
    expect(avisos('2026-11-28')).toEqual(['Se aplicó 27 días después de la dosis 1; el esquema pide al menos 28.']);
    expect(avisos('2026-11-29')).toEqual([]);
    expect(avisos('2026-10-01')).toEqual(['La fecha es anterior a la de la dosis 1.']);
    expect(avisos('2026-12-16')).toEqual(['La fecha de aplicación es futura.']);
  });

  it('completa con todas aprobadas; pendiente sin la primera; sin fecha anterior no hay estimada', () => {
    const tres = [carga(A.d1, 1, '2026-01-01'), carga(A.d2, 2, '2026-02-01'), carga(A.d3, 3, '2026-09-01')];
    const hoy = dia('2026-12-15');
    expect(calcularVacuna(TETANO, tres, [aprobada(A.d1), aprobada(A.d2), aprobada(A.d3)], hoy, 30).estado).toBe('completa');
    expect(calcularVacuna(TETANO, tres, [aprobada(A.d1), aprobada(A.d2)], hoy, 30).estado).toBe('por_revisar');
    expect(calcularVacuna(TETANO, [], [], hoy, 30).estado).toBe('pendiente');
    expect(calcularVacuna(TETANO, [carga(A.d2, 2, '2026-02-01')], [aprobada(A.d2)], hoy, 30).estado).toBe('pendiente');
    const sinFecha = calcularVacuna(TETANO, [carga(A.d1, 1, null)], [aprobada(A.d1)], hoy, 30);
    expect(sinFecha).toMatchObject({ estado: 'al_dia', dosis: [{}, { fechaEstimada: null, estado: 'programada' }, {}] });
  });

  it('configuración: la primera dosis sin días, las demás con días, entre 1 y 10', () => {
    const con = (vacuna_tetano: (number | null)[], margenDias = 30) =>
      ConfigVacunas.safeParse({ esquema: { vacuna_tetano, vacuna_fiebre_amarilla: [null] }, margenDias }).success;
    expect(con([null, 28, 180])).toBe(true);
    expect(con([])).toBe(false);
    expect(con([28])).toBe(false);
    expect(con([null, null])).toBe(false);
    expect(con([null, 3651])).toBe(false);
    expect(con([null, ...Array.from({ length: 10 }, () => 30)])).toBe(false);
    expect(con([null], 366)).toBe(false);
  });
});

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a]);
const ID = CONTRATISTA.id;
const CONSULTA = { id: '88888888-8888-4888-8888-888888888888', empresaId: EMPRESA.id, email: 'consulta@volador.test', nombre: 'Auditor' };

async function montar() {
  const reloj = relojEn('2026-12-06T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  memoria.admins.push({ ...CONSULTA, rol: 'consulta' });
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  const app = createApp(() => services);
  const pedir = (ruta: string, cookie: string, body?: unknown, method = body === undefined ? 'GET' : 'POST') =>
    app.request(
      ruta,
      { method, headers: { cookie, 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) },
      ENV,
    );
  const cookieDe = (res: Response) => (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const admin = async (email = ADMIN.email) => {
    await pedir('/api/admin/login/solicitar', '', { email });
    return cookieDe(await pedir('/api/admin/login/verificar', '', { email, codigo: CODIGO_OTP_VALIDO }));
  };
  const contratista = async () =>
    cookieDe(
      await pedir('/api/sst/login', '', {
        cedula: CEDULA_CONTRATISTA,
        fechaExpedicion: fechaDe(CEDULA_CONTRATISTA),
        codigoEmpresa: CODIGO,
      }),
    );
  /** Sube el archivo y devuelve su id. */
  const subir = async (requisito: string, query = '') => {
    const res = await app.request(
      `/api/contratistas/documentos/${requisito}${query}`,
      { method: 'POST', headers: { cookie: await contratista(), 'content-type': 'application/pdf' }, body: PDF },
      ENV,
    );
    return { status: res.status, id: memoria.archivosContratistas.at(-1)?.id ?? '', cuerpo: (await res.json()) as DocumentosContratista };
  };
  const sst = await admin();
  const revisar = (archivoId: string, body: unknown, cookie = sst, persona = ID) =>
    pedir(`/api/admin/contratistas/${persona}/vacunas/dosis/${archivoId}/revision`, cookie, body);
  const detalle = async (cookie = sst) => (await (await pedir(`/api/admin/contratistas/${ID}`, cookie)).json()) as ContratistaDetalle;
  const lista = async (cookie = sst) => (await (await pedir('/api/admin/contratistas', cookie)).json()) as ContratistasAdmin;
  const avisos = (evento: string) => memoria.tareas.avisos.filter((a) => a.trabajadorId === ID && a.evento === evento);
  const auditadas = () => memoria.auditoria.filter((a) => a.accion === 'revisar_dosis_vacuna');
  return { reloj, memoria, services, pedir, admin, contratista, subir, sst, revisar, detalle, lista, avisos, auditadas };
}

const vacunaDe = (d: Pick<ContratistaDetalle, 'requisitos'>, requisito = 'vacuna_tetano') =>
  d.requisitos.find((r) => r.requisito === requisito)?.vacuna;

describe('revisión de una dosis', () => {
  it('sst aprueba una dosis: las demás siguen por revisar y queda en la auditoría con antes y después', async () => {
    const m = await montar();
    const uno = await m.subir('vacuna_tetano', '?dosis=1&fecha=2026-10-01');
    await m.subir('vacuna_tetano', '?dosis=2&fecha=2026-11-01');
    const res = await m.revisar(uno.id, { estado: 'aprobada' });
    expect(res.status).toBe(200);
    expect(vacunaDe((await res.json()) as ContratistaDetalle)).toMatchObject({
      estado: 'por_revisar',
      dosis: [{ estado: 'aprobada' }, { estado: 'por_revisar' }, { estado: 'programada', fechaEstimada: '2027-04-30' }],
    });
    expect(m.auditadas()).toEqual([
      {
        adminId: ADMIN.id,
        empresaId: EMPRESA.id,
        accion: 'revisar_dosis_vacuna',
        entidad: 'contratista_archivos',
        entidadId: uno.id,
        detalle: {
          antes: JSON.stringify({ vacuna: 'vacuna_tetano', dosis: 1, estado: 'por_revisar', motivo: null }),
          despues: JSON.stringify({ vacuna: 'vacuna_tetano', dosis: 1, estado: 'aprobada', motivo: null }),
        },
      },
    ]);
    // La misma decisión otra vez no deja otra fila.
    expect((await m.revisar(uno.id, { estado: 'aprobada' })).status).toBe(409);
    expect(m.auditadas()).toHaveLength(1);
  });

  it('consulta: 403 sin cambios ni fila de revisión, y solo ve los estados', async () => {
    const m = await montar();
    const { id } = await m.subir('vacuna_tetano', '?dosis=1&fecha=2026-12-01');
    const consulta = await m.admin(CONSULTA.email);
    expect((await m.revisar(id, { estado: 'aprobada' }, consulta)).status).toBe(403);
    expect(m.memoria.vacunas.revisiones.size).toBe(0);
    expect(m.auditadas()).toEqual([]);

    await m.revisar(id, { estado: 'rechazada', motivo: 'Carné de otra persona' });
    const visto = await m.detalle(consulta);
    const requisito = visto.requisitos.find((r) => r.requisito === 'vacuna_tetano');
    expect(requisito).toMatchObject({ estado: 'rechazado', archivos: [], rechazoMotivo: null, vacuna: { estado: 'rechazada' } });
    expect(requisito?.vacuna?.dosis[0]).toEqual({
      dosis: 1,
      estado: 'rechazada',
      archivoId: null,
      fechaAplicacion: null,
      fechaEstimada: null,
      motivo: null,
      advertencias: [],
    });
    expect(JSON.stringify(visto)).not.toContain('2026-12-01');
    expect((await m.pedir('/api/admin/configuracion/vacunas', consulta)).status).toBe(403);
  });

  it('abrir el carné de una vacuna queda como documento sensible', async () => {
    const m = await montar();
    const { id } = await m.subir('vacuna_tetano', '?dosis=1&fecha=2026-12-01');
    const enlace = (await (await m.pedir(`/api/admin/contratistas/archivos/${id}/enlace`, m.sst, {})).json()) as { url: string };
    expect((await m.pedir(enlace.url, m.sst)).status).toBe(200);
    expect(m.memoria.auditoria.filter((a) => a.accion === 'ver_documento_sensible').map((a) => a.entidadId)).toEqual([id]);
  });

  it('rechazar exige motivo (400); con motivo, el contratista recibe un aviso y vuelve a cargar solo esa dosis', async () => {
    const m = await montar();
    const { id } = await m.subir('vacuna_tetano', '?dosis=1&fecha=2026-12-01');
    for (const cuerpo of [{ estado: 'rechazada' }, { estado: 'rechazada', motivo: '  a ' }, { estado: 'por_revisar' }, {}]) {
      expect((await m.revisar(id, cuerpo)).status).toBe(400);
    }
    expect((await m.revisar(id, { estado: 'rechazada', motivo: 'No se lee la fecha' })).status).toBe(200);
    const bandeja = (await (await m.pedir('/api/contratistas/avisos', await m.contratista())).json()) as BandejaAvisos;
    expect(bandeja.items).toHaveLength(1);
    expect(bandeja.items[0]).toMatchObject({
      evento: 'vacuna_dosis_rechazada',
      mensaje: 'El responsable SST rechazó la dosis 1 de tétano. Motivo: No se lee la fecha',
    });

    const nueva = await m.subir('vacuna_tetano', '?dosis=1&fecha=2026-12-01');
    const tetano = nueva.cuerpo.requisitos.find((r) => r.requisito === 'vacuna_tetano');
    expect(tetano).toMatchObject({ estado: 'enviado', vacuna: { estado: 'por_revisar', dosis: [{ archivoId: nueva.id }, {}, {}] } });
    // El archivo reemplazado ya no se revisa.
    expect((await m.revisar(id, { estado: 'aprobada' })).status).toBe(409);
    expect((await m.revisar(nueva.id, { estado: 'aprobada' })).status).toBe(200);
    // Aprobada: no se vuelve a cargar; la siguiente dosis, sí.
    expect((await m.subir('vacuna_tetano', '?dosis=1&fecha=2026-12-01')).status).toBe(409);
    expect((await m.subir('vacuna_tetano', '?dosis=2&fecha=2026-12-06')).status).toBe(200);
    expect((await m.subir('vacuna_tetano', '?dosis=3&fecha=2026-12-07')).status).toBe(400); // futura
  });

  it('las advertencias llegan al responsable SST y no al contratista', async () => {
    const m = await montar();
    await m.subir('vacuna_tetano', '?dosis=1&fecha=2026-12-01');
    const { cuerpo } = await m.subir('vacuna_tetano', '?dosis=2&fecha=2026-12-05');
    expect(cuerpo.requisitos.find((r) => r.requisito === 'vacuna_tetano')?.vacuna?.dosis[1]?.advertencias).toEqual([]);
    expect(vacunaDe(await m.detalle())?.dosis[1]?.advertencias).toHaveLength(1);
  });

  it('la ruta de la vacuna completa responde 410 y no cambia nada; un archivo ajeno o de otro documento, 404', async () => {
    const m = await montar();
    const vacuna = await m.subir('vacuna_tetano', '?dosis=1&fecha=2026-12-01');
    const cedula = await m.subir('cedula');
    const vieja = (accion: string, cuerpo: unknown) =>
      m.pedir(`/api/admin/contratistas/${ID}/requisitos/vacuna_tetano/${accion}`, m.sst, cuerpo);
    for (const res of [await vieja('aprobar', {}), await vieja('rechazar', { motivo: 'Borrosa' })]) {
      expect(res.status).toBe(410);
      expect(((await res.json()) as { codigo: string }).codigo).toBe('vacuna_por_dosis');
    }
    expect(vacunaDe(await m.detalle())?.estado).toBe('por_revisar');
    expect((await m.revisar(cedula.id, { estado: 'aprobada' })).status).toBe(404);
    expect((await m.revisar(vacuna.id, { estado: 'aprobada' }, m.sst, TRABAJADOR.id)).status).toBe(404);
    expect(m.auditadas()).toEqual([]);
  });
});

/** Todo aprobado, con solo la primera dosis de cada vacuna, aplicada hace poco. */
async function conPrimerasDosis(m: Awaited<ReturnType<typeof montar>>) {
  await m.subir('cedula');
  await m.subir('seguridad_social', '?vigencia=2028-12-31');
  for (const r of ['cedula', 'seguridad_social']) await m.pedir(`/api/admin/contratistas/${ID}/requisitos/${r}/aprobar`, m.sst, {});
  for (const v of ['vacuna_tetano', 'vacuna_fiebre_amarilla']) {
    const { id } = await m.subir(v, '?dosis=1&fecha=2026-12-05');
    await m.revisar(id, { estado: 'aprobada' });
  }
  await m.memoria.aprobarEvaluacion(ID, CURSO_VISITANTES.id);
  for (const f of CTR_FORMATOS) {
    await m.memoria.repos.formatos.crearRespuesta({
      trabajadorId: ID,
      formatoId: f.formatoId,
      datos: {},
      firmaPath: null,
      pdfPath: `x/${f.codigo}.pdf`,
      enviadoAt: m.reloj.ahora().toISOString(),
      ipHash: '0'.repeat(64),
      userAgent: null,
      hashSha256: 'a'.repeat(64),
    });
  }
}

describe('esquema en el tiempo', () => {
  it('con solo la dosis 1 aprobada cumple; al atrasarse la 2 falta y sale un solo aviso, sin tocar el certificado', async () => {
    const m = await montar();
    await conPrimerasDosis(m);
    const listo = await m.detalle();
    expect(listo).toMatchObject({ estado: 'listo', faltantes: [] });
    expect(vacunaDe(listo)?.estado).toBe('al_dia');
    expect((await m.pedir(`/api/admin/contratistas/${ID}/certificado`, m.sst, { vigenciaMeses: 12 })).status).toBe(200);
    const emitido = structuredClone(m.memoria.certificados.find((c) => c.trabajadorId === ID));
    expect(emitido).toBeDefined();

    // Dosis 2: desde el 2027-01-02, con 30 días de margen.
    m.reloj.avanzar(57 * 86_400); // 2027-02-01
    expect(await m.services.tareasDiarias.ejecutar()).toMatchObject({ vacunas: 0, fallidas: 0 });
    m.reloj.avanzar(86_400);
    expect(await m.services.tareasDiarias.ejecutar()).toMatchObject({ vacunas: 1, fallidas: 0 });
    expect(await m.services.tareasDiarias.ejecutar()).toMatchObject({ vacunas: 0, fallidas: 0 });
    expect(m.avisos('vacuna_atrasada').map((a) => a.mensaje)).toEqual([
      'Te toca la dosis 2 de tétano desde 02/01/2027. Cuando te la apliquen, carga el carné.',
    ]);

    const sst = await m.admin();
    const atrasado = await m.detalle(sst);
    expect(atrasado.requisitos.find((r) => r.requisito === 'vacuna_tetano')).toMatchObject({
      estado: 'pendiente',
      vacuna: { estado: 'atrasada' },
    });
    expect(atrasado.documentosPendientes).toEqual(['Vacuna tétano']);
    expect(atrasado).toMatchObject({ estado: 'certificado', certificado: { vigente: true } });
    expect(m.memoria.certificados.find((c) => c.trabajadorId === ID)).toEqual(emitido);

    // Una alerta por persona, sin decir cuál vacuna.
    const { alertas, filas } = await m.lista(sst);
    expect(alertas).toEqual([{ trabajadorId: ID, nombre: CONTRATISTA.nombre, tipo: 'vacuna_atrasada', venceEl: '2027-02-01', dias: -1 }]);
    expect(filas[0]?.semaforo.vacunas).toBe('pendiente');
  });

  it('una vacuna con "No poseo" no genera avisos de atraso', async () => {
    const m = await montar();
    await conPrimerasDosis(m);
    // Con una dosis rechazada puede declarar la novedad.
    const { id } = await m.subir('vacuna_tetano', '?dosis=2&fecha=2026-12-06');
    await m.revisar(id, { estado: 'rechazada', motivo: 'Borroso' });
    expect((await m.pedir('/api/contratistas/documentos/vacuna_tetano/no-posee', await m.contratista(), {})).status).toBe(200);
    m.reloj.avanzar(90 * 86_400);
    await m.services.tareasDiarias.ejecutar();
    expect(m.avisos('vacuna_atrasada').map((a) => a.clave)).toEqual([]);
  });

  it('la hepatitis B ya no se pide: lo guardado se conserva, pero no cuenta ni se puede cargar o revisar', async () => {
    const m = await montar();
    const ahora = m.reloj.ahora().toISOString();
    await m.memoria.repos.contratistas.guardarRequisito(ID, 'vacuna_hepatitis_b', { estado: 'no_posee', novedadAt: ahora }, ahora);
    expect(vacunaDe(await m.detalle(), 'vacuna_hepatitis_b')).toBeUndefined();
    expect((await m.lista()).filas[0]).toMatchObject({ novedades: 0, estado: 'pendiente' });
    expect((await m.subir('vacuna_hepatitis_b', '?dosis=1&fecha=2026-12-01')).status).toBe(404);
    const aprobar = `/api/admin/contratistas/${ID}/requisitos/vacuna_hepatitis_b/aceptar-novedad`;
    expect((await m.pedir(aprobar, m.sst, {})).status).toBe(404);
    expect(m.memoria.requisitos.some((r) => r.requisito === 'vacuna_hepatitis_b')).toBe(true);
  });

  it('cambiar el esquema recalcula las fechas, no toca las revisiones y queda en la auditoría', async () => {
    const m = await montar();
    const { id } = await m.subir('vacuna_tetano', '?dosis=1&fecha=2026-12-05');
    await m.revisar(id, { estado: 'aprobada' });
    const ruta = '/api/admin/configuracion/vacunas';
    const antes = (await (await m.pedir(ruta, m.sst)).json()) as ConfigVacunas;
    expect(antes).toEqual({
      esquema: { vacuna_tetano: [null, 28, 180], vacuna_fiebre_amarilla: [null] },
      margenDias: 30,
    });
    const nueva = { esquema: { ...antes.esquema, vacuna_tetano: [null, 60] }, margenDias: 10 };
    expect((await m.pedir(ruta, m.sst, { ...nueva, margenDias: 400 }, 'PUT')).status).toBe(400);
    expect((await m.pedir(ruta, await m.admin(CONSULTA.email), nueva, 'PUT')).status).toBe(403);
    const res = await m.pedir(ruta, m.sst, nueva, 'PUT');
    expect(await res.json()).toEqual(nueva);
    expect(vacunaDe(await m.detalle())?.dosis).toMatchObject([
      { estado: 'aprobada' },
      { estado: 'programada', fechaEstimada: '2027-02-03' },
    ]);
    await m.pedir(ruta, m.sst, nueva, 'PUT'); // sin cambios: no audita
    expect(m.memoria.auditoria.filter((a) => a.accion === 'vacunas_esquema_actualizado').map((a) => a.detalle)).toEqual([
      { antes: JSON.stringify(antes), despues: JSON.stringify(nueva) },
    ]);
  });
});
