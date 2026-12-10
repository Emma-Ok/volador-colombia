import {
  LIMITES_EMPRESA,
  listaImagenes,
  type ConfiguracionEmpresa,
  type MarcaEmpresaPayload,
  type SesionTrabajador,
} from '@volador/shared';
import { PDFDocument, PDFName, PDFNumber, PDFRawStream, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { createServices } from '../src/aplicacion/index.ts';
import { problemaImagen } from '../src/dominio/marca.ts';
import {
  ACT,
  ADMIN,
  ADMIN_OTRA_EMPRESA,
  CODIGO_OTP_VALIDO,
  CONFIG_PRUEBAS,
  CURSO,
  EMPRESA,
  PROGRAMA,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
  uuid,
} from './fakes.ts';
import { pngReal } from './fakesMarca.ts';

/** Logo, firmas y cargos de los certificados (0030): panel, emisión, inmutabilidad y aviso cuando algo falta. */

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };
const CONSULTA = { id: '66666666-6666-4666-8666-000000000003', empresaId: EMPRESA.id, email: 'consulta@volador.test', nombre: 'Consulta' };
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');
// Cada imagen con un ancho propio: así se reconoce cuál quedó dentro del PDF.
const LOGO = pngReal(361, 108);
const LOGO_NUEVO = pngReal(362, 108, 90);
const FIRMA_SST = pngReal(301, 88);
const FIRMA_REP = pngReal(302, 88);
const TRES = { logo: b64(LOGO), firma_sst: b64(FIRMA_SST), firma_representante: b64(FIRMA_REP) };

function montar() {
  const reloj = relojEn('2026-12-10T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  memoria.admins.push({ ...CONSULTA, rol: 'consulta' });
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  const app = createApp(() => services);
  const request = (path: string, init?: RequestInit) => app.request(path, init, ENV);
  const enviar = (cookie: string, method: string, body: unknown) => ({
    method,
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify(body),
  });
  const ingresarAdmin = async (email: string) => {
    await request('/api/admin/login/solicitar', enviar('', 'POST', { email }));
    const res = await request('/api/admin/login/verificar', enviar('', 'POST', { email, codigo: CODIGO_OTP_VALIDO }));
    return (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  };
  const guardar = (cookie: string, payload: MarcaEmpresaPayload) => request('/api/admin/empresa', enviar(cookie, 'PUT', payload));
  const emitir = () =>
    services.certificado.emitir({
      trabajadorId: TRABAJADOR.id,
      programa: { id: PROGRAMA.id, nombre: PROGRAMA.nombre, proyecto: PROGRAMA.proyecto },
      cursoId: CURSO.id,
      requierePeligros: false,
      intento: { id: uuid(9000), puntaje: 9, total: 10 },
    });
  const avisos = () => memoria.notificaciones.bandeja.filter((n) => n.evento === 'certificado_sin_imagen');
  const acciones = () => memoria.auditoria.map((a) => a.accion).filter((a) => a.startsWith('empresa_'));
  return { ...memoria, services, request, enviar, ingresarAdmin, guardar, emitir, avisos, acciones };
}

/** Anchos de las imágenes a color de un PDF (pdf-lib guarda la transparencia como otra imagen del mismo ancho). */
async function anchos(pdf: Uint8Array | undefined): Promise<number[]> {
  const doc = await PDFDocument.load(pdf ?? new Uint8Array());
  const encontrados = doc.context.enumerateIndirectObjects().flatMap(([, objeto]) => {
    if (!(objeto instanceof PDFRawStream) || objeto.dict.get(PDFName.of('Subtype')) !== PDFName.of('Image')) return [];
    const ancho = objeto.dict.get(PDFName.of('Width'));
    return ancho instanceof PDFNumber ? [ancho.asNumber()] : [];
  });
  return [...new Set(encontrados)].sort((a, b) => a - b);
}

const codigoDe = async (res: Response) => [res.status, ((await res.json()) as { codigo?: string }).codigo];

describe('reglas de la imagen', () => {
  it('solo PNG o JPG de hasta 500 KB y 2000 px por lado', () => {
    expect(problemaImagen(LOGO)).toBeNull();
    expect(problemaImagen(new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toContain('PNG o JPG');
    expect(problemaImagen(pngReal(LIMITES_EMPRESA.ladoMaximo + 1, 1))).toContain('píxeles');
    expect(problemaImagen(LOGO.slice(0, 12))).toContain('dañado');
    const pesada = new Uint8Array(LIMITES_EMPRESA.imagenBytes + 1);
    pesada.set(LOGO);
    expect(problemaImagen(pesada)).toContain('500 KB');
  });

  it('lista en español', () => {
    expect(listaImagenes(['logo'])).toBe('logo');
    expect(listaImagenes(['logo', 'firma_sst', 'firma_representante'])).toBe(
      'logo, firma del responsable SST y firma del representante legal',
    );
  });
});

describe('panel: /api/admin/empresa', () => {
  it('sin sesión 401; rol consulta 403 en todo y sin cambios', async () => {
    const m = montar();
    const consulta = await m.ingresarAdmin(CONSULTA.email);
    for (const [metodo, ruta] of [
      ['GET', ''],
      ['PUT', ''],
      ['POST', '/vista-previa'],
      ['GET', '/imagenes/firma_sst'],
    ] as const) {
      const init = (cookie: string) =>
        metodo === 'GET' ? { headers: { cookie } } : m.enviar(cookie, metodo, { cargoResponsableSst: 'Otro' });
      expect((await m.request(`/api/admin/empresa${ruta}`, init(''))).status).toBe(401);
      expect(await codigoDe(await m.request(`/api/admin/empresa${ruta}`, init(consulta)))).toEqual([403, 'solo_responsable_sst']);
    }
    expect(m.marca.empresa).toEqual(EMPRESA);
    expect(m.acciones()).toEqual([]);
  });

  it('guarda lo que cambia, con antes y después en la auditoría (sin la imagen)', async () => {
    const m = montar();
    const cookie = await m.ingresarAdmin(ADMIN.email);
    const res = await m.guardar(cookie, { imagenes: { logo: TRES.logo }, cargoResponsableSst: '  Coordinadora SG-SST ' });
    expect(res.status).toBe(200);
    const config = (await res.json()) as ConfiguracionEmpresa;
    expect(config.responsableSst).toEqual({ nombre: EMPRESA.responsableSst, cargo: 'Coordinadora SG-SST' });
    expect(config.imagenes.logo.estado).toBe('cargada');
    expect(config.imagenes.firma_sst).toEqual({ estado: 'sin_cargar', version: null });
    expect(m.marca.empresa.imagenes.logo).toMatch(new RegExp(`^${EMPRESA.id}/logo-[0-9a-f]{24}\\.png$`));

    const entrada = m.auditoria.find((a) => a.accion === 'empresa_marca_actualizada');
    expect(entrada?.detalle['antes']).toBe(JSON.stringify({ imagenes: { logo: null }, responsableSstCargo: null }));
    expect(String(entrada?.detalle['despues'])).toContain('Coordinadora SG-SST');
    expect(JSON.stringify(entrada)).not.toContain(TRES.logo.slice(0, 40));
  });

  it('quitar una imagen o un cargo los deja vacíos, pero no borra el archivo', async () => {
    const m = montar();
    const cookie = await m.ingresarAdmin(ADMIN.email);
    await m.guardar(cookie, { imagenes: TRES, cargoResponsableSst: 'Coordinadora' });
    await m.guardar(cookie, { imagenes: { logo: null }, cargoResponsableSst: '' });
    expect(m.marca.empresa).toMatchObject({ responsableSstCargo: null, imagenes: { logo: null } });
    expect(m.marca.empresa.imagenes.firma_sst).not.toBeNull();
    expect(m.marca.archivos.size).toBe(3);
  });

  it('rechaza lo que no se podría dibujar en el PDF y no guarda nada', async () => {
    const m = montar();
    const cookie = await m.ingresarAdmin(ADMIN.email);
    const danada = LOGO.slice(0, 60);
    expect(await codigoDe(await m.guardar(cookie, { imagenes: { logo: b64(danada) } }))).toEqual([400, 'imagen_invalida']);
    const pdf = new TextEncoder().encode('%PDF-1.7 no es imagen');
    expect(await codigoDe(await m.guardar(cookie, { imagenes: { firma_sst: b64(pdf) } }))).toEqual([400, 'imagen_invalida']);
    expect(await codigoDe(await m.guardar(cookie, { imagenes: { logo: 'no es base64' } }))).toEqual([400, 'datos_invalidos']);
    expect(await codigoDe(await m.guardar(cookie, {}))).toEqual([400, 'sin_cambios']);
    expect(await codigoDe(await m.guardar(cookie, { cargoResponsableSst: 'x'.repeat(81) }))).toEqual([400, 'datos_invalidos']);
    expect(m.marca.archivos.size).toBe(0);
  });

  it('abrir una firma queda en la auditoría; el logo no', async () => {
    const m = montar();
    const cookie = await m.ingresarAdmin(ADMIN.email);
    expect(await codigoDe(await m.request('/api/admin/empresa/imagenes/logo', { headers: { cookie } }))).toEqual([
      404,
      'imagen_no_encontrada',
    ]);
    await m.guardar(cookie, { imagenes: TRES });
    const logo = await m.request('/api/admin/empresa/imagenes/logo', { headers: { cookie } });
    expect(logo.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await logo.arrayBuffer())).toEqual(LOGO);
    await m.request('/api/admin/empresa/imagenes/firma_sst', { headers: { cookie } });
    expect(m.acciones()).toEqual(['empresa_marca_actualizada', 'empresa_firma_consultada']);
    expect((await m.request('/api/admin/empresa/imagenes/otra', { headers: { cookie } })).status).toBe(404);
  });

  it('un admin de otra empresa no llega a las imágenes de esta', async () => {
    const m = montar();
    await m.guardar(await m.ingresarAdmin(ADMIN.email), { imagenes: TRES });
    const ajena = await m.ingresarAdmin(ADMIN_OTRA_EMPRESA.email);
    const res = await m.request('/api/admin/empresa/imagenes/firma_sst', { headers: { cookie: ajena } });
    expect(res.status).not.toBe(200);
  });

  it('vista previa: PDF con los cambios sin guardar; no guarda nada', async () => {
    const m = montar();
    const cookie = await m.ingresarAdmin(ADMIN.email);
    await m.guardar(cookie, { imagenes: TRES });
    const antes = m.marca.empresa;
    const res = await m.request(
      '/api/admin/empresa/vista-previa',
      m.enviar(cookie, 'POST', { imagenes: { logo: b64(LOGO_NUEVO), firma_sst: null } }),
    );
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(await anchos(new Uint8Array(await res.arrayBuffer()))).toEqual([302, 362]);
    expect(m.marca.empresa).toBe(antes);
    expect(m.marca.archivos.size).toBe(3);
    expect(m.certificados).toHaveLength(0);
  });

  it('las tres imágenes en el máximo de tamaño caben en una sola petición', () => {
    const base64 = 'A'.repeat(Math.ceil(LIMITES_EMPRESA.imagenBytes / 3) * 4);
    const cuerpo = JSON.stringify({ imagenes: { logo: base64, firma_sst: base64, firma_representante: base64 } });
    expect(cuerpo.length + 1000).toBeLessThan(2 * 1024 * 1024);
  });
});

describe('certificado', () => {
  it('lleva logo, firmas y cargos; cambiarlos después no toca el emitido, ni al regenerar su PDF', async () => {
    const m = montar();
    const cookie = await m.ingresarAdmin(ADMIN.email);
    await m.guardar(cookie, { imagenes: TRES, cargoResponsableSst: 'Coordinadora SG-SST' });
    const emitido = await m.emitir();
    expect(emitido.datos).toMatchObject({ responsable_sst_cargo: 'Coordinadora SG-SST', imagenes: m.marca.empresa.imagenes });
    expect(await anchos(m.archivos.get(emitido.pdfPath ?? ''))).toEqual([301, 302, 361]);
    expect(m.avisos()).toEqual([]);

    await m.guardar(cookie, { imagenes: { logo: b64(LOGO_NUEVO), firma_sst: null }, cargoResponsableSst: 'Otro cargo' });
    m.archivos.clear();
    const { contenido } = await m.services.certificado.pdfDeEmpresa(EMPRESA.id, emitido.codigo);
    expect(await anchos(contenido)).toEqual([301, 302, 361]);
    expect(m.certificados[0]?.datos.responsable_sst_cargo).toBe('Coordinadora SG-SST');
  });

  it('sin imágenes cargadas: se emite y avisa con prioridad alta, aunque las reglas estén apagadas', async () => {
    const m = montar();
    m.notificaciones.reglas.forEach((r) => Object.assign(r, { activa: false }));
    const emitido = await m.emitir();
    expect(emitido.pdfPath).not.toBeNull();
    // Solo los responsables SST (no el rol consulta).
    expect(m.avisos()).toHaveLength(1);
    expect(m.avisos()[0]).toMatchObject({
      adminId: ADMIN.id,
      reglaId: null,
      prioridad: 'alta',
      titulo: `Certificado incompleto: ${TRABAJADOR.nombre}`,
      enlace: '/admin/configuracion/empresa',
      entidadId: emitido.id,
    });
    expect(m.avisos()[0]?.mensaje).toContain('logo, firma del responsable SST y firma del representante legal');
    // Emitir otra vez devuelve el mismo y no repite el aviso.
    await m.emitir();
    expect(m.avisos()).toHaveLength(1);
  });

  it('una firma que no se puede leer: avisa, no guarda el PDF incompleto y la descarga siguiente sale completa', async () => {
    const m = montar();
    const cookie = await m.ingresarAdmin(ADMIN.email);
    await m.guardar(cookie, { imagenes: TRES });
    const ruta = m.marca.empresa.imagenes.firma_sst ?? '';
    m.marca.archivos.delete(ruta);

    const emitido = await m.emitir();
    expect(emitido.pdfPath).toBeNull();
    expect(m.archivos.size).toBe(0);
    expect(m.avisos()[0]?.mensaje).toBe('No se pudo leer: firma del responsable SST. Se intentará de nuevo al descargarlo.');
    const config = (await (await m.request('/api/admin/empresa', { headers: { cookie } })).json()) as ConfiguracionEmpresa;
    expect(config.imagenes.firma_sst.estado).toBe('no_disponible');

    m.marca.archivos.set(ruta, FIRMA_SST);
    const { contenido } = await m.services.certificado.pdfDeEmpresa(EMPRESA.id, emitido.codigo);
    expect(await anchos(contenido)).toEqual([301, 302, 361]);
    expect(m.archivos.size).toBe(1);
  });

  it('si fallan las notificaciones, el certificado se emite igual', async () => {
    const m = montar();
    m.notificaciones.fallar.activo = true;
    expect((await m.emitir()).codigo).toMatch(/^VC-2026-/);
  });

  it('el aviso se ve en la campana', async () => {
    const m = montar();
    const cookie = await m.ingresarAdmin(ADMIN.email);
    await m.emitir();
    const lista = (await (await m.request('/api/admin/notificaciones?prioridad=alta', { headers: { cookie } })).json()) as {
      total: number;
    };
    expect(lista.total).toBe(1);
  });

  it('un cargo de 80 caracteres cabe en el espacio de la firma con la letra mínima', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    expect(font.widthOfTextAtSize('COORDINADORA DEL SISTEMA DE GESTIÓN '.repeat(3).slice(0, LIMITES_EMPRESA.cargo), 4)).toBeLessThan(240);
  });
});

describe('formatos firmados', () => {
  const SESION: SesionTrabajador = {
    trabajadorId: TRABAJADOR.id,
    empresaId: EMPRESA.id,
    nombre: TRABAJADOR.nombre,
    audiencia: 'trabajador',
  };

  it('usan el logo de la empresa; sin él (o si no se puede leer), el del formato original', async () => {
    const m = montar();
    const { formato, actividadId } = prepararFormato(m);
    const previa = async () => {
      const r = await m.services.formatos.vistaPrevia(SESION, actividadId, { datos: {}, firma: null });
      if (!r.ok) throw r.error;
      return anchos(r.valor.contenido);
    };
    expect(formato).toBeDefined();
    expect(await previa()).toEqual([254]);
    await m.guardar(await m.ingresarAdmin(ADMIN.email), { imagenes: { logo: TRES.logo } });
    expect(await previa()).toEqual([361]);
    m.marca.archivos.clear();
    expect(await previa()).toEqual([254]);
  });
});

/** Un formato mínimo sin campos obligatorios en la primera actividad del programa. */
function prepararFormato(m: ReturnType<typeof montar>) {
  const formato = {
    id: uuid(7001),
    empresaId: EMPRESA.id,
    codigo: 'SST-FOR-999',
    titulo: 'Formato de prueba',
    proceso: 'SST',
    version: '1',
    fechaVersion: '10-12-2026',
    esquema: { secciones: [{ id: 's', titulo: 'Sección', campos: [{ id: 'nota', etiqueta: 'Nota', tipo: 'texto' as const }] }] },
  };
  m.formatos.push(formato as never);
  const [programa] = m.programas;
  if (!programa) throw new Error('sin programa');
  m.programas[0] = {
    ...programa,
    secciones: programa.secciones.map((s) => ({
      ...s,
      actividades: s.actividades.map((a) => (a.id === ACT.formato1 ? ({ ...a, formatoId: formato.id } as typeof a) : a)),
    })),
  };
  return { formato, actividadId: ACT.formato1 };
}
