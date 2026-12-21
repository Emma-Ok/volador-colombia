import type { Cuenta, ListaTrabajadores, ResumenAdmin } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { createServices } from '../src/aplicacion/index.ts';
import { actividadesEnOrden } from '../src/dominio/programa.ts';
import {
  ADMIN,
  CEDULA,
  CODIGO_OTP_VALIDO,
  CONFIG_PRUEBAS,
  CONTRATISTA,
  FECHA,
  OTRO_TRABAJADOR,
  PROGRAMA,
  PROGRAMA_CONTRATISTAS,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
} from './fakes.ts';

/**
 * Acceso al panel: la protección real está en el backend. Un trabajador con su sesión del portal que llama directo
 * a `/api/admin/*` recibe 403 `solo_admin` (sin datos); sin ninguna sesión, 401. El saludo del header (`/cuenta`)
 * solo trae `admin` con una sesión de admin válida: de eso depende que se pinte el botón "Panel SST".
 */

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };

const json = (body: unknown, cookie?: string, method = 'POST') => ({
  method,
  headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
  body: JSON.stringify(body),
});
const conCookie = (cookie: string) => ({ headers: { cookie } });

function montar() {
  const reloj = relojEn('2026-12-05T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  const app = createApp(() => services);
  const request = (path: string, init?: RequestInit) => app.request(path, init, ENV);
  const cookieDe = (res: Response) => (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

  const loginTrabajador = async () =>
    cookieDe(await request('/api/sst/login', json({ cedula: CEDULA, fechaExpedicion: FECHA, codigoEmpresa: 'VOLADOR' })));
  async function loginAdmin() {
    await request('/api/admin/login/solicitar', json({ email: ADMIN.email }));
    return cookieDe(await request('/api/admin/login/verificar', json({ email: ADMIN.email, codigo: CODIGO_OTP_VALIDO })));
  }
  return { request, loginTrabajador, loginAdmin, memoria };
}

/** Lecturas y acciones del panel que un trabajador intentaría llamar a mano. */
const RUTAS_GET = [
  '/api/admin/me',
  '/api/admin/resumen',
  '/api/admin/trabajadores',
  '/api/admin/trabajadores?buscar=laura',
  `/api/admin/trabajadores/${OTRO_TRABAJADOR.id}`,
  '/api/admin/exportar/cumplimiento.csv',
  '/api/admin/contratistas',
  '/api/admin/contenido/evaluaciones',
];

describe('acceso al panel admin', () => {
  it('un trabajador con sesión recibe 403 solo_admin en las rutas del panel, sin datos', async () => {
    const { request, loginTrabajador, memoria } = montar();
    const cookie = await loginTrabajador();
    expect(cookie).toMatch(/^sst_sesion=/);

    for (const ruta of RUTAS_GET) {
      const res = await request(ruta, conCookie(cookie));
      expect(res.status, ruta).toBe(403);
      const cuerpo = await res.text();
      expect(JSON.parse(cuerpo), ruta).toMatchObject({ codigo: 'solo_admin' });
      expect(cuerpo, ruta).not.toContain(OTRO_TRABAJADOR.cedula);
    }
    const reiniciar = await request(`/api/admin/trabajadores/${OTRO_TRABAJADOR.id}/reiniciar`, json({}, cookie));
    expect(reiniciar.status).toBe(403);
    const editar = await request(`/api/admin/trabajadores/${OTRO_TRABAJADOR.id}`, json({ nombre: 'Cambiado' }, cookie, 'PATCH'));
    expect(editar.status).toBe(403);
    // Nada llegó a la auditoría ni a los datos: el rechazo es antes del servicio.
    expect(memoria.auditoria).toEqual([]);
  });

  it('sin sesión (o con una sesión del trabajador inventada) es 401: hay que ingresar', async () => {
    const { request } = montar();
    for (const cookie of ['', 'sst_sesion=token-que-no-existe']) {
      const res = await request('/api/admin/trabajadores', conCookie(cookie));
      expect(res.status).toBe(401);
      expect(await res.json()).toMatchObject({ codigo: 'admin_no_autenticado' });
    }
  });

  it('una sesión de admin vencida sigue siendo 401 aunque haya sesión de trabajador (vuelve a ingresar)', async () => {
    const { request, loginTrabajador } = montar();
    const trabajador = await loginTrabajador();
    const res = await request('/api/admin/resumen', conCookie(`${trabajador}; sst_admin=vencido`));
    expect(res.status).toBe(401);
  });

  it('/cuenta trae admin solo con la sesión del panel (de eso depende el botón "Panel SST")', async () => {
    const { request, loginTrabajador, loginAdmin } = montar();
    const trabajador = await loginTrabajador();
    const soloTrabajador = (await (await request('/api/sst/cuenta', conCookie(trabajador))).json()) as Cuenta;
    expect(soloTrabajador).toEqual({ trabajador: { nombre: TRABAJADOR.nombre, audiencia: 'trabajador' }, admin: null });

    const admin = await loginAdmin();
    const conAdmin = (await (await request('/api/sst/cuenta', conCookie(admin))).json()) as Cuenta;
    expect(conAdmin).toEqual({ trabajador: null, admin: { nombre: ADMIN.nombre } });
  });

  it('lista a trabajadores y contratistas: empresa (solo del contratista), registro, avance con su programa; busca y pagina', async () => {
    const { request, loginAdmin } = montar();
    const cookie = await loginAdmin();
    // Flujo real: el CSV asocia al contratista con su empresa (la BD solo lo permite con tipo Contratista, 0012).
    const csv = `cedula,nombre,cargo,tipo,empresa_contratista,nit\n${CONTRATISTA.cedula},${CONTRATISTA.nombre},${CONTRATISTA.cargo},Contratista,Perforaciones del Sur SAS,900.555.111-2\n`;
    const importacion = await request('/api/admin/trabajadores/importar', json({ csv }, cookie));
    expect(await importacion.json()).toMatchObject({ errores: [] });

    const lista = (await (await request('/api/admin/trabajadores', conCookie(cookie))).json()) as ListaTrabajadores;
    expect(lista).toMatchObject({ pagina: 1, porPagina: 20, total: 3 });
    // Trabajador directo: sin empresa (el panel muestra "—").
    expect(lista.filas.find((f) => f.id === TRABAJADOR.id)).toMatchObject({
      nombre: TRABAJADOR.nombre,
      cedula: TRABAJADOR.cedula,
      tipo: 'Trabajador',
      empresaContratista: null,
      // `REGISTRO_FALSO` (15:00 UTC) es el mismo día en Bogotá.
      registradoEl: '2026-01-10',
      actividadesTotal: actividadesEnOrden(PROGRAMA).length,
    });
    // Contratista: su empresa y el avance medido con el programa de contratistas.
    expect(lista.filas.find((f) => f.id === CONTRATISTA.id)).toMatchObject({
      cedula: CONTRATISTA.cedula,
      tipo: 'Contratista',
      empresaContratista: 'Perforaciones del Sur SAS',
      registradoEl: '2026-01-10',
      actividadesCompletadas: 0,
      actividadesTotal: actividadesEnOrden(PROGRAMA_CONTRATISTAS).length,
      estado: 'sin_iniciar',
    });

    const porDocumento = (await (
      await request(`/api/admin/trabajadores?buscar=${CONTRATISTA.cedula}`, conCookie(cookie))
    ).json()) as ListaTrabajadores;
    expect(porDocumento.filas.map((f) => f.id)).toEqual([CONTRATISTA.id]);
    const porNombre = (await (await request('/api/admin/trabajadores?buscar=laura', conCookie(cookie))).json()) as ListaTrabajadores;
    expect(porNombre.filas.map((f) => f.id)).toEqual([OTRO_TRABAJADOR.id]);
    const soloTrabajadores = (await (
      await request('/api/admin/trabajadores?tipo=Trabajador', conCookie(cookie))
    ).json()) as ListaTrabajadores;
    expect(soloTrabajadores.filas.every((f) => f.empresaContratista === null)).toBe(true);
    const segunda = (await (await request('/api/admin/trabajadores?pagina=2', conCookie(cookie))).json()) as ListaTrabajadores;
    expect(segunda).toMatchObject({ pagina: 2, total: 3, filas: [] });
  });

  it('el resumen separa por tipo y sus totales coinciden con la lista', async () => {
    const { request, loginAdmin } = montar();
    const cookie = await loginAdmin();
    const resumen = (await (await request('/api/admin/resumen', conCookie(cookie))).json()) as ResumenAdmin;
    const lista = (await (await request('/api/admin/trabajadores', conCookie(cookie))).json()) as ListaTrabajadores;
    expect(resumen.porTipo.Trabajador.personas).toBe(lista.filas.filter((f) => f.tipo === 'Trabajador').length);
    expect(resumen.porTipo.Contratista.personas).toBe(lista.filas.filter((f) => f.tipo === 'Contratista').length);
    expect(resumen.personas).toBe(lista.total);
  });
});
