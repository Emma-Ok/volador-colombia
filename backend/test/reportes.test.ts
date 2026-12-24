import {
  SEDE_SIN_REGISTRAR,
  erroresCambioReporte,
  reporteVencido,
  type ConfiguracionReportes,
  type FormularioReporte,
  type ListaReportes,
  type MisReportes,
  type ReporteCreado,
  type ReporteDetalle,
} from '@volador/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import { createServices } from '../src/aplicacion/index.ts';
import { tipoFotoPorFirma } from '../src/dominio/reportes.ts';
import { PERFIL_LABORAL_VACIO } from '../src/puertos/formatos.ts';
import {
  ADMIN,
  ADMIN_OTRA_EMPRESA,
  CEDULA,
  CEDULA_CONTRATISTA,
  CEDULA_OTRO,
  CODIGO,
  CODIGO_OTP_VALIDO,
  CONFIG_PRUEBAS,
  CONTRATISTA,
  EMPRESA,
  OTRA_EMPRESA,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  fechaDe,
  relojEn,
} from './fakes.ts';
import { CATEGORIAS_POR_DEFECTO, URL_FORM_PRECARGADA } from './fakesReportes.ts';

/** Reportes de actos y condiciones inseguras (0029): portal, canal público, gestión y configuración del panel. */

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };
const SST_2 = { id: '66666666-6666-4666-8666-000000000002', empresaId: EMPRESA.id, email: 'sst2@volador.test', nombre: 'Segundo SST' };
const CONSULTA = { id: '66666666-6666-4666-8666-000000000003', empresaId: EMPRESA.id, email: 'consulta@volador.test', nombre: 'Consulta' };

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]);
const EXE = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03]);
const CLAVE_1 = '0b5f3c1a-1111-4111-8111-000000000001';
const CLAVE_2 = '0b5f3c1a-1111-4111-8111-000000000002';

function montar() {
  const reloj = relojEn('2026-12-05T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  memoria.admins.push({ ...SST_2, rol: 'sst' }, { ...CONSULTA, rol: 'consulta' });
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  const app = createApp(() => services);
  const request = (path: string, init?: RequestInit) => app.request(path, init, ENV);
  const enviar = (cookie: string, method: string, body: unknown = {}, extra: Record<string, string> = {}) => ({
    method,
    headers: { 'content-type': 'application/json', cookie, ...extra },
    body: JSON.stringify(body),
  });
  const cookieDe = (res: Response) => (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const ingresar = async (cedula: string) =>
    cookieDe(await request('/api/sst/login', enviar('', 'POST', { cedula, fechaExpedicion: fechaDe(cedula), codigoEmpresa: CODIGO })));
  const ingresarAdmin = async (email: string) => {
    await request('/api/admin/login/solicitar', enviar('', 'POST', { email }));
    return cookieDe(await request('/api/admin/login/verificar', enviar('', 'POST', { email, codigo: CODIGO_OTP_VALIDO })));
  };
  const leer = async <T>(path: string, cookie: string) => (await (await request(path, { headers: { cookie } })).json()) as T;
  const categoria = (nombre: string) =>
    memoria.reportes.categorias.find((c) => c.empresaId === EMPRESA.id && c.nombre === nombre)?.id ?? '';
  const payload = (cambios: Record<string, unknown> = {}) => ({
    tipo: 'condicion',
    categoriaId: categoria('Eléctrico'),
    lugar: 'Bodega, frente 3',
    sede: 'Cobrasco',
    descripcion: 'Cable pelado junto a la mezcladora',
    ...cambios,
  });
  const reportar = async (cookie: string, cambios: Record<string, unknown> = {}) =>
    (await (await request('/api/reportes', enviar(cookie, 'POST', payload(cambios)))).json()) as ReporteCreado;
  const foto = (cookie: string, id: string, cuerpo: Uint8Array, tipo = 'image/png', clave?: string) =>
    request(`/api/reportes/${id}/foto`, {
      method: 'POST',
      headers: { cookie, 'content-type': tipo, ...(clave ? { 'idempotency-key': clave } : {}) },
      body: new Uint8Array(cuerpo),
    });
  const gestionar = (cookie: string, id: string, cambio: unknown) => request(`/api/admin/reportes/${id}`, enviar(cookie, 'PATCH', cambio));
  return { ...memoria, reloj, request, enviar, ingresar, ingresarAdmin, leer, categoria, payload, reportar, foto, gestionar };
}

const codigoDe = async (res: Response) => [res.status, ((await res.json()) as { codigo?: string }).codigo];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('reglas de la gestión (shared)', () => {
  it('descartar y reabrir exigen comentario; cerrar, acción correctiva (nueva o la que ya tenía)', () => {
    const codigos = (...args: Parameters<typeof erroresCambioReporte>) => erroresCambioReporte(...args).map((e) => e.codigo);
    const abierto = { estado: 'abierto', accionCorrectiva: null } as const;
    expect(codigos(abierto, {})).toEqual(['sin_cambios']);
    expect(codigos(abierto, { estado: 'descartado' })).toEqual(['comentario_requerido']);
    expect(codigos(abierto, { estado: 'cerrado', accionCorrectiva: '  ' })).toEqual(['accion_correctiva_requerida']);
    expect(codigos({ ...abierto, accionCorrectiva: 'Se cambió el cable' }, { estado: 'cerrado' })).toEqual([]);
    expect(codigos({ estado: 'cerrado', accionCorrectiva: 'x' }, { estado: 'en_gestion' })).toEqual(['comentario_requerido']);
    expect(codigos({ estado: 'cerrado', accionCorrectiva: 'x' }, { estado: 'descartado', comentario: 'y' })).toEqual([
      'transicion_invalida',
    ]);
  });

  it('vencido: compromiso anterior a hoy y aún pendiente', () => {
    expect(reporteVencido({ estado: 'abierto', fechaCompromiso: '2026-12-04' }, '2026-12-05')).toBe(true);
    expect(reporteVencido({ estado: 'en_gestion', fechaCompromiso: '2026-12-05' }, '2026-12-05')).toBe(false);
    expect(reporteVencido({ estado: 'cerrado', fechaCompromiso: '2026-12-01' }, '2026-12-05')).toBe(false);
  });

  it('la foto se reconoce por su firma (JPG, PNG y WebP)', () => {
    expect(tipoFotoPorFirma(PNG)).toBe('image/png');
    expect(tipoFotoPorFirma(WEBP)).toBe('image/webp');
    expect(tipoFotoPorFirma(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(tipoFotoPorFirma(EXE)).toBeNull();
    expect(tipoFotoPorFirma(WEBP.slice(0, 8))).toBeNull();
  });
});

describe('portal: reportar', () => {
  it('sin sesión → 401; con sesión, formulario con las categorías activas en orden y la sede de la persona', async () => {
    const m = montar();
    for (const ruta of ['/api/reportes/formulario', '/api/reportes/mios']) expect((await m.request(ruta)).status).toBe(401);
    expect((await m.request('/api/reportes', m.enviar('', 'POST', m.payload()))).status).toBe(401);

    m.perfiles.set(TRABAJADOR.id, { ...PERFIL_LABORAL_VACIO, sede: 'Cobrasco' });
    const otro = m.reportes.categorias.find((c) => c.nombre === 'Animales' && c.empresaId === EMPRESA.id);
    Object.assign(otro ?? {}, { activa: false });
    const formulario = await m.leer<FormularioReporte>('/api/reportes/formulario', await m.ingresar(CEDULA));
    expect(formulario.sede).toBe('Cobrasco');
    expect(formulario.categorias.map((c) => c.nombre)).toEqual(CATEGORIAS_POR_DEFECTO.filter((n) => n !== 'Animales'));
  });

  it('crea el reporte (201) con consecutivo y avisa a los responsables SST, sin la descripción', async () => {
    const m = montar();
    const res = await m.request('/api/reportes', m.enviar(await m.ingresar(CEDULA), 'POST', m.payload()));
    expect(res.status).toBe(201);
    const creado = (await res.json()) as ReporteCreado;
    expect(creado).toMatchObject({ consecutivo: 'RCI-0001', estado: 'abierto', tieneFoto: false });

    const avisos = m.notificaciones.bandeja.filter((n) => n.evento === 'reporte_condicion_nuevo');
    expect(avisos.map((n) => n.adminId).sort()).toEqual([ADMIN.id, SST_2.id].sort());
    expect(avisos[0]).toMatchObject({
      prioridad: 'alta',
      titulo: 'Nuevo reporte RCI-0001: condición insegura',
      mensaje: `${TRABAJADOR.nombre} reportó condición insegura en Bodega, frente 3 (categoría: Eléctrico). Revísalo y asigna un responsable.`,
      enlace: `/admin/reportes/${creado.id}`,
      entidadTipo: 'reporte_condicion',
      entidadId: creado.id,
    });
    expect(JSON.stringify(avisos)).not.toContain('Cable pelado');
    expect(JSON.stringify(avisos)).not.toContain(SEDE_SIN_REGISTRAR);
    expect(m.reportes.eventos).toMatchObject([{ reporteId: creado.id, tipo: 'creado', adminId: null }]);
  });

  it('si la notificación falla, el reporte queda guardado igual (201)', async () => {
    const m = montar();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const cookie = await m.ingresar(CEDULA);
    m.notificaciones.fallar.activo = true;
    expect((await m.request('/api/reportes', m.enviar(cookie, 'POST', m.payload()))).status).toBe(201);
    expect(m.reportes.reportes).toHaveLength(1);
    expect(m.notificaciones.bandeja).toHaveLength(0);
  });

  it('datos inválidos → 400 (zod, categoría inactiva o de otra empresa, clave que no es UUID)', async () => {
    const m = montar();
    const cookie = await m.ingresar(CEDULA);
    const crear = (cambios: Record<string, unknown>, extra = {}) =>
      m.request('/api/reportes', m.enviar(cookie, 'POST', m.payload(cambios), extra));
    for (const malo of [
      { tipo: 'accidente' },
      { categoriaId: 'x' },
      { lugar: '   ' },
      { descripcion: '' },
      { descripcion: 'a'.repeat(1001) },
      { estado: 'cerrado' },
    ])
      expect(await codigoDe(await crear(malo))).toEqual([400, 'datos_invalidos']);
    const ajena = m.reportes.categorias.find((c) => c.empresaId === OTRA_EMPRESA.id);
    expect(await codigoDe(await crear({ categoriaId: ajena?.id }))).toEqual([400, 'categoria_invalida']);
    expect(await codigoDe(await crear({}, { 'idempotency-key': 'abc' }))).toEqual([400, 'datos_invalidos']);
    expect(m.reportes.reportes).toHaveLength(0);
  });

  it('el mismo envío con la misma clave no crea otro reporte ni otro aviso', async () => {
    const m = montar();
    const cookie = await m.ingresar(CEDULA);
    const enviar = async (clave: string) =>
      (await (
        await m.request('/api/reportes', m.enviar(cookie, 'POST', m.payload(), { 'idempotency-key': clave }))
      ).json()) as ReporteCreado;
    const primero = await enviar(CLAVE_1);
    expect((await enviar(CLAVE_1)).id).toBe(primero.id);
    expect(m.reportes.reportes).toHaveLength(1);
    expect(m.notificaciones.bandeja).toHaveLength(2); // uno por responsable SST
    expect((await enviar(CLAVE_2)).consecutivo).toBe('RCI-0002');
  });

  it('un contratista también reporta y cada quien ve solo los suyos', async () => {
    const m = montar();
    const contratista = await m.ingresar(CEDULA_CONTRATISTA);
    const trabajador = await m.ingresar(CEDULA);
    const suyo = await m.reportar(contratista, { tipo: 'acto' });
    const mio = await m.reportar(trabajador);
    expect((await m.leer<MisReportes>('/api/reportes/mios', trabajador)).reportes.map((r) => r.id)).toEqual([mio.id]);
    expect((await m.leer<MisReportes>('/api/reportes/mios', contratista)).reportes.map((r) => r.id)).toEqual([suyo.id]);
    expect(m.reportes.reportes.find((r) => r.id === suyo.id)?.trabajadorId).toBe(CONTRATISTA.id);
  });
});

describe('portal: foto del reporte', () => {
  it('se guarda una vez; el reintento con la misma clave no la repite y otra foto → 409', async () => {
    const m = montar();
    const cookie = await m.ingresar(CEDULA);
    const { id } = await m.reportar(cookie);
    const res = await m.foto(cookie, id, PNG, 'image/png', CLAVE_1);
    expect([res.status, ((await res.json()) as ReporteCreado).tieneFoto]).toEqual([200, true]);
    expect((await m.foto(cookie, id, PNG, 'image/png', CLAVE_1)).status).toBe(200);
    expect(await codigoDe(await m.foto(cookie, id, WEBP, 'image/webp', CLAVE_2))).toEqual([409, 'foto_registrada']);
    const [ruta] = [...m.reportes.bucket.keys()];
    expect(m.reportes.bucket.size).toBe(1);
    expect(ruta).toMatch(new RegExp(`^${EMPRESA.id}/${id}-[0-9a-f]{32}\\.png$`));
  });

  it('reporte ajeno → 404 sin guardar nada', async () => {
    const m = montar();
    const { id } = await m.reportar(await m.ingresar(CEDULA));
    const otro = await m.ingresar(CEDULA_OTRO);
    expect(await codigoDe(await m.foto(otro, id, PNG))).toEqual([404, 'reporte_no_encontrado']);
    expect(await codigoDe(await m.foto(otro, CLAVE_1, PNG))).toEqual([404, 'reporte_no_encontrado']);
    expect(m.reportes.bucket.size).toBe(0);
    expect((await m.leer<MisReportes>('/api/reportes/mios', otro)).reportes).toEqual([]);
  });

  it('tipo falso → 415, vacía → 400, más de 5 MB → 413; entre 2 y 5 MB pasa (no aplica el límite general)', async () => {
    const m = montar();
    const cookie = await m.ingresar(CEDULA);
    const { id } = await m.reportar(cookie);
    const deMegas = (mb: number) => {
      const bytes = new Uint8Array(Math.round(mb * 1024 * 1024));
      bytes.set(PNG);
      return bytes;
    };
    expect(await codigoDe(await m.foto(cookie, id, EXE))).toEqual([415, 'tipo_no_permitido']);
    expect(await codigoDe(await m.foto(cookie, id, WEBP, 'image/png'))).toEqual([415, 'tipo_no_permitido']);
    expect(await codigoDe(await m.foto(cookie, id, PNG, 'application/pdf'))).toEqual([415, 'tipo_no_permitido']);
    expect(await codigoDe(await m.foto(cookie, id, new Uint8Array()))).toEqual([400, 'archivo_vacio']);
    expect(await codigoDe(await m.foto(cookie, id, deMegas(5.1)))).toEqual([413, 'archivo_demasiado_grande']);
    expect(m.reportes.bucket.size).toBe(0);
    expect((await m.foto(cookie, id, deMegas(3))).status).toBe(200);
  });
});

describe('canal público y QR', () => {
  it('interno por defecto: sin URL, con el código de la empresa de `?empresa=` o de la sesión', async () => {
    const m = montar();
    const canal = async (query = '', cookie = '') => m.leer(`/api/publico/reportes/canal${query}`, cookie);
    const interno = { canal: 'interno', url: null, codigoEmpresa: CODIGO };
    expect(await canal(`?empresa=${CODIGO.toLowerCase()}`)).toEqual(interno);
    expect(await canal('', await m.ingresar(CEDULA))).toEqual(interno);
    // Dos empresas en las pruebas y nadie dice cuál: canal interno sin código.
    expect(await canal()).toEqual({ ...interno, codigoEmpresa: null });
    expect(await canal('?empresa=NOEXISTE')).toEqual({ ...interno, codigoEmpresa: null });
  });

  it('externo: devuelve la URL configurada; al volver a interno deja de salir y la URL se conserva en el panel', async () => {
    const m = montar();
    const cookie = await m.ingresarAdmin(ADMIN.email);
    const url = 'https://forms.example.com/reporte';
    const cambiar = (canal: string, direccion: string | null) =>
      m.request('/api/admin/reportes/canal', m.enviar(cookie, 'PUT', { canal, url: direccion }));
    expect((await cambiar('externo', url)).status).toBe(200);
    expect(await m.leer(`/api/publico/reportes/canal?empresa=${CODIGO}`, '')).toEqual({ canal: 'externo', url, codigoEmpresa: CODIGO });

    const vuelta = (await (await cambiar('interno', url)).json()) as ConfiguracionReportes;
    expect(vuelta.canal).toMatchObject({ canal: 'interno', url });
    expect(await m.leer(`/api/publico/reportes/canal?empresa=${CODIGO}`, '')).toMatchObject({ canal: 'interno', url: null });

    const registros = m.auditoria.filter((a) => a.accion === 'reporte_canal_actualizado');
    expect(registros).toHaveLength(2);
    expect(JSON.parse(String(registros[0]?.detalle['antes']))).toEqual({ canal: 'interno', url: URL_FORM_PRECARGADA });
    expect(JSON.parse(String(registros[0]?.detalle['despues']))).toEqual({ canal: 'externo', url });
    for (const mala of [null, 'http://inseguro.example.com', 'javascript:alert(1)'])
      expect(await codigoDe(await cambiar('externo', mala))).toEqual([400, 'datos_invalidos']);
  });

  it('el QR es un SVG que cambia con el origen de la petición y el código de la empresa', async () => {
    const m = montar();
    const qr = async (url: string) => {
      const res = await m.request(url);
      expect([res.status, res.headers.get('content-type')]).toEqual([200, 'image/svg+xml']);
      return res.text();
    };
    const local = await qr(`http://localhost:4321/api/publico/reportes/qr.svg?empresa=${CODIGO}`);
    expect(local).toContain('<svg');
    expect(local).toContain('href="data:image/jpeg;base64,');
    expect(await qr(`https://qa.ejemplo.com/api/publico/reportes/qr.svg?empresa=${CODIGO}`)).not.toBe(local);
    expect(await qr('http://localhost:4321/api/publico/reportes/qr.svg')).not.toBe(local);
  });
});

describe('panel: gestión', () => {
  async function conReporte() {
    const m = montar();
    const trabajador = await m.ingresar(CEDULA);
    const { id } = await m.reportar(trabajador);
    return { ...m, trabajador, id, sst: await m.ingresarAdmin(ADMIN.email) };
  }

  it('sin sesión del panel → 401; un trabajador → 403; otra empresa → 404 y lista vacía', async () => {
    const m = await conReporte();
    expect((await m.request('/api/admin/reportes')).status).toBe(401);
    expect((await m.request(`/api/admin/reportes/${m.id}`, { headers: { cookie: m.trabajador } })).status).toBe(403);
    const otra = await m.ingresarAdmin(ADMIN_OTRA_EMPRESA.email);
    expect(await codigoDe(await m.request(`/api/admin/reportes/${m.id}`, { headers: { cookie: otra } }))).toEqual([
      404,
      'reporte_no_encontrado',
    ]);
    expect(await codigoDe(await m.gestionar(otra, m.id, { estado: 'en_gestion' }))).toEqual([404, 'reporte_no_encontrado']);
    expect((await m.leer<ListaReportes>('/api/admin/reportes', otra)).total).toBe(0);
  });

  it('transición inválida → 409 y no cambia nada', async () => {
    const m = await conReporte();
    expect((await m.gestionar(m.sst, m.id, { estado: 'descartado', comentario: 'Duplicado de RCI-0000' })).status).toBe(200);
    const antes = JSON.stringify(m.reportes.reportes);
    expect(await codigoDe(await m.gestionar(m.sst, m.id, { estado: 'cerrado', accionCorrectiva: 'x' }))).toEqual([
      409,
      'transicion_invalida',
    ]);
    expect(await codigoDe(await m.gestionar(m.sst, m.id, { estado: 'abierto' }))).toEqual([409, 'transicion_invalida']);
    expect(JSON.stringify(m.reportes.reportes)).toBe(antes);
  });

  it('cerrar sin acción correctiva → 400; con ella queda cerrado, y solo entonces la ve quien reportó', async () => {
    const m = await conReporte();
    expect(await codigoDe(await m.gestionar(m.sst, m.id, { estado: 'cerrado' }))).toEqual([400, 'accion_correctiva_requerida']);
    const mio = async () => (await m.leer<MisReportes>('/api/reportes/mios', m.trabajador)).reportes[0];

    const avance = { estado: 'en_gestion', accionCorrectiva: 'Se cambió el cable', comentario: 'Nota interna: revisar al contratista' };
    expect((await m.gestionar(m.sst, m.id, avance)).status).toBe(200);
    expect(await mio()).toMatchObject({ estado: 'en_gestion', accionCorrectiva: null });

    const cerrado = (await (await m.gestionar(m.sst, m.id, { estado: 'cerrado' })).json()) as ReporteDetalle;
    expect(cerrado).toMatchObject({ estado: 'cerrado', accionCorrectiva: 'Se cambió el cable', transiciones: ['en_gestion'] });
    expect(cerrado.cerradoEn).not.toBeNull();
    const visto = await mio();
    expect(visto).toMatchObject({ estado: 'cerrado', accionCorrectiva: 'Se cambió el cable' });
    expect(JSON.stringify(visto)).not.toContain('Nota interna');

    const reabierto = await m.gestionar(m.sst, m.id, { estado: 'en_gestion', comentario: 'Volvió a pelarse' });
    expect(((await reabierto.json()) as ReporteDetalle).cerradoEn).toBeNull();
    expect((await mio())?.accionCorrectiva).toBeNull();
  });

  it('sst asigna y pone fecha: historial legible y audit_log con antes y después', async () => {
    const m = await conReporte();
    const res = await m.gestionar(m.sst, m.id, {
      estado: 'en_gestion',
      responsableAdminId: SST_2.id,
      fechaCompromiso: '2026-12-04',
      comentario: 'Urgente',
    });
    const detalle = (await res.json()) as ReporteDetalle;
    expect(detalle).toMatchObject({ responsable: { id: SST_2.id }, fechaCompromiso: '2026-12-04', vencido: true });
    expect(detalle.persona).toMatchObject({ nombre: TRABAJADOR.nombre, enlace: `/admin/trabajadores/${TRABAJADOR.id}` });
    expect(detalle.responsables.map((r) => r.id).sort()).toEqual([ADMIN.id, SST_2.id].sort());
    expect(detalle.historial.map((e) => e.tipo)).toEqual(['creado', 'estado', 'asignacion', 'gestion']);
    expect(detalle.historial[1]).toMatchObject({ comentario: 'Urgente', antes: { estado: 'abierto' }, despues: { estado: 'en_gestion' } });
    expect(detalle.historial[2]).toMatchObject({ antes: { responsable: null }, despues: { responsable: SST_2.nombre } });

    const [registro] = m.auditoria.filter((a) => a.accion === 'reporte_actualizado');
    expect(registro).toMatchObject({ adminId: ADMIN.id, entidad: 'reportes_condicion', entidadId: m.id });
    expect(JSON.parse(String(registro?.detalle['antes']))).toEqual({ estado: 'abierto', responsableAdminId: null, fechaCompromiso: null });
    expect(JSON.parse(String(registro?.detalle['despues']))).toEqual({
      estado: 'en_gestion',
      responsableAdminId: SST_2.id,
      fechaCompromiso: '2026-12-04',
    });
  });

  it('responsable que no es sst activo → 400; cuerpo inválido o sin cambios → 400', async () => {
    const m = await conReporte();
    for (const id of [CONSULTA.id, ADMIN_OTRA_EMPRESA.id])
      expect(await codigoDe(await m.gestionar(m.sst, m.id, { responsableAdminId: id }))).toEqual([400, 'responsable_invalido']);
    expect(await codigoDe(await m.gestionar(m.sst, m.id, {}))).toEqual([400, 'sin_cambios']);
    expect(await codigoDe(await m.gestionar(m.sst, m.id, { estado: 'abierto' }))).toEqual([400, 'sin_cambios']);
    for (const malo of [{ estado: 'resuelto' }, { fechaCompromiso: '05/12/2026' }, { consecutivo: 'RCI-9' }])
      expect(await codigoDe(await m.gestionar(m.sst, m.id, malo))).toEqual([400, 'datos_invalidos']);
  });

  it('dos admins a la vez: el segundo recibe 409 y no pisa al primero', async () => {
    const m = await conReporte();
    const original = m.repos.reportes.actualizar;
    vi.spyOn(m.repos.reportes, 'actualizar').mockImplementationOnce(async (leido, cambios, momento) => {
      await original({ ...leido }, { estado: 'descartado' }, '2026-12-05T15:00:01.000Z');
      return original(leido, cambios, momento);
    });
    expect(await codigoDe(await m.gestionar(m.sst, m.id, { estado: 'en_gestion' }))).toEqual([409, 'reporte_cambio']);
    expect(m.reportes.reportes[0]?.estado).toBe('descartado');
  });

  it('un comentario suelto queda en el historial sin tocar el reporte', async () => {
    const m = await conReporte();
    const antes = m.reportes.reportes[0]?.updatedAt;
    const detalle = (await (await m.gestionar(m.sst, m.id, { comentario: 'Llamé al jefe de obra' })).json()) as ReporteDetalle;
    expect(detalle.historial.at(-1)).toMatchObject({ tipo: 'comentario', comentario: 'Llamé al jefe de obra', admin: { id: ADMIN.id } });
    expect(m.reportes.reportes[0]?.updatedAt).toBe(antes);
  });

  it('consulta ve la lista, el detalle y la configuración, pero no gestiona ni configura (403)', async () => {
    const m = await conReporte();
    const cookie = await m.ingresarAdmin(CONSULTA.email);
    for (const ruta of ['', `/${m.id}`, '/configuracion'])
      expect((await m.request(`/api/admin/reportes${ruta}`, { headers: { cookie } })).status).toBe(200);
    const antes = JSON.stringify([m.reportes.reportes, m.reportes.categorias, [...m.reportes.ajustes]]);
    const cat = m.categoria('Otro');
    const negadas: [string, string, unknown][] = [
      [`/${m.id}`, 'PATCH', { estado: 'en_gestion' }],
      ['/categorias', 'POST', { nombre: 'Nueva' }],
      [`/categorias/${cat}`, 'PATCH', { activa: false }],
      ['/categorias/orden', 'PUT', { ids: [cat] }],
      ['/canal', 'PUT', { canal: 'externo', url: 'https://forms.example.com/x' }],
    ];
    for (const [ruta, metodo, cuerpo] of negadas)
      expect(await codigoDe(await m.request(`/api/admin/reportes${ruta}`, m.enviar(cookie, metodo, cuerpo)))).toEqual([
        403,
        'solo_responsable_sst',
      ]);
    expect(JSON.stringify([m.reportes.reportes, m.reportes.categorias, [...m.reportes.ajustes]])).toBe(antes);
    expect(m.auditoria.filter((a) => a.accion.startsWith('reporte_'))).toHaveLength(0);
  });

  it('lista: filtros, vencidos, contadores sin filtrar y paginación', async () => {
    const m = await conReporte();
    await m.reportar(m.trabajador, { tipo: 'acto', sede: 'Bogotá', categoriaId: m.categoria('No uso de EPP') });
    await m.gestionar(m.sst, m.id, { fechaCompromiso: '2026-12-01' });
    const lista = (query: string) => m.leer<ListaReportes>(`/api/admin/reportes${query}`, m.sst);

    const todos = await lista('');
    expect(todos.items.map((r) => r.consecutivo)).toEqual(['RCI-0002', 'RCI-0001']);
    expect(todos.contadores).toEqual({ abiertos: 2, enGestion: 0, vencidos: 1, cerrados: 0, descartados: 0, total: 2 });
    expect(todos.sedes).toEqual(['Bogotá', 'Cobrasco']);
    const consecutivos = async (query: string) => (await lista(query)).items.map((r) => r.consecutivo);
    expect(await consecutivos('?vencidos=1')).toEqual(['RCI-0001']);
    expect(await consecutivos('?tipo=acto')).toEqual(['RCI-0002']);
    expect(await consecutivos(`?sede=${encodeURIComponent('Bogotá')}`)).toEqual(['RCI-0002']);
    expect(await consecutivos(`?categoriaId=${m.categoria('Eléctrico')}`)).toEqual(['RCI-0001']);
    expect(await consecutivos('?estado=cerrado')).toEqual([]);
    expect(await consecutivos('?desde=2026-12-06')).toEqual([]);
    expect(await consecutivos('?hasta=2026-12-05&porPagina=1&pagina=2')).toEqual(['RCI-0001']);
    expect((await lista('?estado=cerrado')).contadores.total).toBe(2);
    expect(await consecutivos('?desde=2026-12-05&hasta=2026-12-05')).toHaveLength(2);
    const alReves = await m.request('/api/admin/reportes?desde=2026-12-05&hasta=2026-12-04', { headers: { cookie: m.sst } });
    expect(await codigoDe(alReves)).toEqual([400, 'datos_invalidos']);
  });

  it('la foto sale con un enlace firmado de 60 s atado al admin y queda auditada', async () => {
    const m = await conReporte();
    const pedir = (cookie: string) => m.request(`/api/admin/reportes/${m.id}/foto/enlace`, m.enviar(cookie, 'POST'));
    expect(await codigoDe(await pedir(m.sst))).toEqual([404, 'archivo_no_encontrado']);
    await m.foto(m.trabajador, m.id, PNG);

    const { url, expiraEnSegundos } = (await (await pedir(m.sst)).json()) as { url: string; expiraEnSegundos: number };
    expect(expiraEnSegundos).toBe(60);
    expect(url).not.toContain(EMPRESA.id); // ni la ruta del bucket
    const res = await m.request(url, { headers: { cookie: m.sst } });
    expect([res.status, res.headers.get('content-type'), res.headers.get('x-content-type-options')]).toEqual([200, 'image/png', 'nosniff']);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);
    expect(m.auditoria.filter((a) => a.accion === 'reporte_foto_consultada')).toHaveLength(1);

    const otro = await m.ingresarAdmin(SST_2.email);
    expect(await codigoDe(await m.request(url, { headers: { cookie: otro } }))).toEqual([410, 'enlace_vencido']);
    expect((await m.request(url)).status).toBe(401);
    m.reloj.avanzar(61);
    expect(await codigoDe(await m.request(url, { headers: { cookie: m.sst } }))).toEqual([410, 'enlace_vencido']);
  });
});

describe('panel: categorías', () => {
  it('sst crea, renombra, desactiva y ordena; todo queda en audit_log', async () => {
    const m = montar();
    const cookie = await m.ingresarAdmin(ADMIN.email);
    const pedir = (ruta: string, metodo: string, cuerpo: unknown) =>
      m.request(`/api/admin/reportes/categorias${ruta}`, m.enviar(cookie, metodo, cuerpo));
    const creada = await pedir('', 'POST', { nombre: ' Señalización ' });
    expect(creada.status).toBe(201);
    const { categorias } = (await creada.json()) as ConfiguracionReportes;
    const nueva = categorias.at(-1);
    expect(nueva).toMatchObject({ nombre: 'Señalización', activa: true, orden: 10 });

    const id = nueva?.id ?? '';
    expect((await pedir(`/${id}`, 'PATCH', { nombre: 'Señalización vial', activa: false })).status).toBe(200);
    const ids = [id, ...categorias.filter((c) => c.id !== id).map((c) => c.id)];
    const ordenadas = (await (await pedir('/orden', 'PUT', { ids })).json()) as ConfiguracionReportes;
    expect(ordenadas.categorias[0]).toMatchObject({ nombre: 'Señalización vial', activa: false, orden: 1 });
    expect(m.auditoria.map((a) => a.accion)).toEqual(
      expect.arrayContaining(['reporte_categoria_creada', 'reporte_categoria_actualizada', 'reporte_categorias_ordenadas']),
    );
  });

  it('nombre repetido → 409, orden incompleto → 400, ajena → 404 y siempre queda una activa', async () => {
    const m = montar();
    const cookie = await m.ingresarAdmin(ADMIN.email);
    const pedir = (ruta: string, metodo: string, cuerpo: unknown) =>
      m.request(`/api/admin/reportes/categorias${ruta}`, m.enviar(cookie, metodo, cuerpo));
    const propias = m.reportes.categorias.filter((c) => c.empresaId === EMPRESA.id);
    const [primera, ...resto] = propias;
    const ajena = m.reportes.categorias.find((c) => c.empresaId === OTRA_EMPRESA.id);
    expect(await codigoDe(await pedir('', 'POST', { nombre: 'Químicos' }))).toEqual([409, 'categoria_duplicada']);
    expect(await codigoDe(await pedir('', 'POST', { nombre: ' ' }))).toEqual([400, 'datos_invalidos']);
    expect(await codigoDe(await pedir('/orden', 'PUT', { ids: [primera?.id] }))).toEqual([400, 'orden_invalido']);
    expect(await codigoDe(await pedir(`/${ajena?.id}`, 'PATCH', { activa: false }))).toEqual([404, 'categoria_no_encontrada']);
    for (const c of resto) expect((await pedir(`/${c.id}`, 'PATCH', { activa: false })).status).toBe(200);
    expect(await codigoDe(await pedir(`/${primera?.id}`, 'PATCH', { activa: false }))).toEqual([409, 'sin_categorias_activas']);
  });
});
