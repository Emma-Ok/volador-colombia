import type {
  ConsolidadoPeligros,
  ContratistaDetalle,
  ContratistasAdmin,
  ImportacionResultado,
  ListaReportes,
  ListaTrabajadores,
  ReporteCreado,
  ResumenAdmin,
  SituacionPersona,
  TrabajadorDetalle,
} from '@volador/shared';
import { RetirarPayloadSchema } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { createServices } from '../src/aplicacion/index.ts';
import {
  ADMIN,
  ADMIN_OTRA_EMPRESA,
  CATALOGO,
  CEDULA,
  CODIGO,
  CODIGO_OTP_VALIDO,
  CONFIG_PRUEBAS,
  CONTRATISTA,
  CURSO,
  EMPRESA,
  FECHA,
  OTRO_TRABAJADOR,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
} from './fakes.ts';

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };
const CONSULTA = { id: '66666666-6666-4666-8666-000000000003', empresaId: EMPRESA.id, email: 'consulta@volador.test', nombre: 'Consulta' };
const MOTIVO = 'Terminó el contrato';

async function montar() {
  const reloj = relojEn('2026-12-05T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  memoria.admins.push({ ...CONSULTA, rol: 'consulta' });
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  const app = createApp(() => services);
  const pedir = (method: string, path: string, cookie = '', body?: unknown) =>
    app.request(
      path,
      {
        method,
        headers: { cookie, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
      ENV,
    );
  const cookieDe = (res: Response) => (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const ingresarAdmin = async (email: string) => {
    await pedir('POST', '/api/admin/login/solicitar', '', { email });
    return cookieDe(await pedir('POST', '/api/admin/login/verificar', '', { email, codigo: CODIGO_OTP_VALIDO }));
  };
  const ingresar = (fechaExpedicion = FECHA) =>
    pedir('POST', '/api/sst/login', '', { cedula: CEDULA, fechaExpedicion, codigoEmpresa: CODIGO });
  const sst = await ingresarAdmin(ADMIN.email);
  const leer = async <T>(path: string, cookie = sst) => (await (await pedir('GET', path, cookie)).json()) as T;
  const retirar = (id: string, cookie = sst, motivo = MOTIVO) => pedir('POST', `/api/admin/trabajadores/${id}/retirar`, cookie, { motivo });
  const reactivar = (id: string, cookie = sst) => pedir('POST', `/api/admin/trabajadores/${id}/reactivar`, cookie, {});
  const prueba = (id: string, esPrueba: boolean, cookie = sst) =>
    pedir('PATCH', `/api/admin/trabajadores/${id}/prueba`, cookie, { esPrueba });
  const cedulas = async (query = '') => (await leer<ListaTrabajadores>(`/api/admin/trabajadores${query}`)).filas.map((f) => f.cedula);
  return { memoria, services, reloj, pedir, cookieDe, ingresar, ingresarAdmin, sst, leer, retirar, reactivar, prueba, cedulas };
}

const error = async (res: Response) => [res.status, ((await res.json()) as { codigo?: string }).codigo];

describe('retirar: acceso al portal', () => {
  it('no puede ingresar ni seguir con la sesión abierta; el aviso solo sale con los datos correctos', async () => {
    const t = await montar();
    const cookie = t.cookieDe(await t.ingresar());
    expect((await t.pedir('GET', '/api/sst/programa', cookie)).status).toBe(200);

    expect((await t.retirar(TRABAJADOR.id)).status).toBe(200);
    expect((await t.pedir('GET', '/api/sst/programa', cookie)).status).toBe(401);
    expect([...t.memoria.sesiones.values()].some((s) => s.trabajadorId === TRABAJADOR.id)).toBe(false);

    const bloqueado = await t.ingresar();
    expect(bloqueado.status).toBe(403);
    expect(bloqueado.headers.get('set-cookie')).toBeNull();
    expect(await bloqueado.json()).toMatchObject({ codigo: 'acceso_inactivo', mensaje: 'Tu acceso está inactivo, comunícate con SST.' });
    // Con otra fecha, el mismo 401 de siempre: no revela que la persona existe ni que está retirada.
    expect(await error(await t.ingresar('1999-01-01'))).toEqual([401, 'datos_no_coinciden']);
  });

  it('una sesión que se creó justo antes del retiro tampoco sirve (la consulta exige que esté activa)', async () => {
    const t = await montar();
    const cookie = t.cookieDe(await t.ingresar());
    await t.memoria.repos.situaciones.retirar(TRABAJADOR.id, EMPRESA.id, { fecha: '2026-12-05', motivo: MOTIVO, adminId: ADMIN.id });
    expect((await t.pedir('GET', '/api/sst/programa', cookie)).status).toBe(401);
  });

  it('reactivar: vuelve a entrar con su historial intacto y la lista lo muestra de nuevo', async () => {
    const t = await montar();
    await t.memoria.aprobarEvaluacion(TRABAJADOR.id, CURSO.id);
    const intentos = structuredClone(t.memoria.intentos);
    await t.retirar(TRABAJADOR.id);
    const res = await t.reactivar(TRABAJADOR.id);
    expect(res.status).toBe(200);
    expect((await res.json()) as SituacionPersona).toEqual({
      situacion: 'activo',
      fechaRetiro: null,
      motivoRetiro: null,
      retiradoPor: null,
      esPrueba: false,
    });
    expect((await t.ingresar()).status).toBe(200);
    expect(t.memoria.intentos).toEqual(intentos);
    expect(await t.cedulas()).toContain(TRABAJADOR.cedula);
    expect(await t.cedulas('?situacion=retirados')).toEqual([]);
  });
});

describe('quién cuenta en el panel', () => {
  it('retirados y de prueba salen del resumen, la lista, los CSV y el tablero de contratistas', async () => {
    const t = await montar();
    const antes = await t.leer<ResumenAdmin>('/api/admin/resumen');
    await t.retirar(TRABAJADOR.id);
    await t.prueba(OTRO_TRABAJADOR.id, true);
    await t.retirar(CONTRATISTA.id);

    const resumen = await t.leer<ResumenAdmin>('/api/admin/resumen');
    expect(resumen.personas).toBe(antes.personas - 3);
    expect(resumen.porTipo.Contratista.personas).toBe(antes.porTipo.Contratista.personas - 1);
    expect(await t.cedulas()).toEqual([]);
    expect((await t.leer<ContratistasAdmin>('/api/admin/contratistas')).kpis.total).toBe(0);

    for (const archivo of ['cumplimiento.csv', 'contratistas.csv']) {
      const csv = await (await t.pedir('GET', `/api/admin/exportar/${archivo}`, t.sst)).text();
      for (const p of [TRABAJADOR, OTRO_TRABAJADOR, CONTRATISTA]) expect(csv, archivo).not.toContain(p.cedula);
    }
    // La matriz sociodemográfica sale de esta lectura.
    expect(await t.memoria.repos.formatos.listTrabajadoresConPerfil(EMPRESA.id)).toEqual([]);
  });

  it('se encuentran en sus listas, con la fecha y el motivo', async () => {
    const t = await montar();
    await t.retirar(TRABAJADOR.id);
    await t.prueba(OTRO_TRABAJADOR.id, true);
    const { filas, total } = await t.leer<ListaTrabajadores>('/api/admin/trabajadores?situacion=retirados');
    expect(total).toBe(1);
    expect(filas[0]).toMatchObject({
      id: TRABAJADOR.id,
      situacion: 'retirado',
      fechaRetiro: '2026-12-05',
      motivoRetiro: MOTIVO,
      esPrueba: false,
    });
    expect(await t.cedulas('?situacion=prueba')).toEqual([OTRO_TRABAJADOR.cedula]);
    // Un valor desconocido no abre otra lista: se ignora.
    expect(await t.cedulas('?situacion=todos')).toEqual([CONTRATISTA.cedula]);
  });

  it('peligros y reportes de condiciones: los de un retirado siguen contando; los de una cuenta de prueba no', async () => {
    const t = await montar();
    await t.memoria.aprobarEvaluacion(TRABAJADOR.id, CURSO.id);
    const cookie = t.cookieDe(await t.ingresar());
    await t.pedir('POST', `/api/sst/cursos/${CURSO.id}/peligros`, cookie, {
      cursoId: CURSO.id,
      area: 'Frente 3',
      actividad: 'Formaleta',
      items: [{ peligroId: CATALOGO[0]?.id, nivelPercibido: 'alto' }],
    });
    const creado = (await (
      await t.pedir('POST', '/api/reportes', cookie, {
        tipo: 'condicion',
        categoriaId: t.memoria.reportes.categorias.find((c) => c.empresaId === EMPRESA.id)?.id,
        lugar: 'Bodega',
        sede: 'Cobrasco',
        descripcion: 'Cable pelado',
      })
    ).json()) as ReporteCreado;
    const visto = async () => {
      const reportes = await t.leer<ListaReportes>('/api/admin/reportes');
      const consolidado = await t.leer<ConsolidadoPeligros>('/api/admin/peligros');
      const csv = await (await t.pedir('GET', '/api/admin/exportar/peligros.csv', t.sst)).text();
      return {
        reportes: reportes.items.map((r) => r.id),
        total: reportes.contadores.total,
        peligros: consolidado.reportes.length,
        csv: csv.includes(TRABAJADOR.cedula),
      };
    };
    const todo = { reportes: [creado.id], total: 1, peligros: 1, csv: true };
    expect(await visto()).toEqual(todo);
    await t.retirar(TRABAJADOR.id);
    expect(await visto()).toEqual(todo);
    await t.prueba(TRABAJADOR.id, true);
    expect(await visto()).toEqual({ reportes: [], total: 0, peligros: 0, csv: false });
  });

  it('una cuenta de prueba entra al portal pero no genera notificaciones', async () => {
    const t = await montar();
    const contexto = { trabajadorId: TRABAJADOR.id, valores: { formato: 'SST-FOR-057' }, entidad: null };
    await t.services.notificaciones.notificar('formato_firmado', contexto);
    const antes = t.memoria.notificaciones.bandeja.length;
    expect(antes).toBeGreaterThan(0);
    await t.prueba(TRABAJADOR.id, true);
    expect((await t.ingresar()).status).toBe(200);
    await t.services.notificaciones.notificar('formato_firmado', contexto);
    expect(t.memoria.notificaciones.bandeja).toHaveLength(antes);
  });
});

describe('permisos, auditoría y reglas', () => {
  it('cada acción queda en audit_log con antes y después', async () => {
    const t = await montar();
    await t.retirar(TRABAJADOR.id);
    await t.reactivar(TRABAJADOR.id);
    await t.prueba(TRABAJADOR.id, true);
    await t.prueba(TRABAJADOR.id, true); // repetido: no cambia nada y no se audita
    const entradas = t.memoria.auditoria.filter((a) => a.entidadId === TRABAJADOR.id);
    expect(entradas.map((a) => a.accion)).toEqual(['retirar_persona', 'reactivar_persona', 'marcar_prueba']);
    const leerJson = (v: unknown) => JSON.parse(String(v)) as SituacionPersona;
    const [retiro, reactivacion, marca] = entradas;
    expect(retiro).toMatchObject({ adminId: ADMIN.id, empresaId: EMPRESA.id, entidad: 'trabajador' });
    expect(leerJson(retiro?.detalle['antes']).situacion).toBe('activo');
    expect(leerJson(retiro?.detalle['despues'])).toMatchObject({ situacion: 'retirado', motivoRetiro: MOTIVO, fechaRetiro: '2026-12-05' });
    // Al reactivar, el retiro anterior solo queda aquí.
    expect(leerJson(reactivacion?.detalle['antes'])).toMatchObject({ motivoRetiro: MOTIVO });
    expect(leerJson(marca?.detalle['despues']).esPrueba).toBe(true);
  });

  it('el rol consulta recibe 403 (auditado) y otra empresa 404; sin sesión, 401', async () => {
    const t = await montar();
    const consulta = await t.ingresarAdmin(CONSULTA.email);
    for (const accion of [t.retirar, t.reactivar])
      expect(await error(await accion(TRABAJADOR.id, consulta))).toEqual([403, 'solo_responsable_sst']);
    expect(await error(await t.prueba(TRABAJADOR.id, true, consulta))).toEqual([403, 'solo_responsable_sst']);
    expect(t.memoria.auditoria.filter((a) => a.accion === 'situacion_denegada')).toHaveLength(3);

    const ajeno = await t.ingresarAdmin(ADMIN_OTRA_EMPRESA.email);
    for (const accion of [t.retirar, t.reactivar]) expect((await accion(TRABAJADOR.id, ajeno)).status).toBe(404);
    expect((await t.prueba(TRABAJADOR.id, true, ajeno)).status).toBe(404);
    expect((await t.retirar(TRABAJADOR.id, 'sst_admin=falsa')).status).toBe(401);
    expect(t.memoria.situaciones.vigente(TRABAJADOR.id)).toBe(true);
  });

  it('el motivo es obligatorio y corto; repetir la acción → 409', async () => {
    const t = await montar();
    expect((await t.retirar(TRABAJADOR.id, t.sst, '  ')).status).toBe(400);
    expect(RetirarPayloadSchema.safeParse({ motivo: 'x'.repeat(201) }).success).toBe(false);
    expect(await error(await t.reactivar(TRABAJADOR.id))).toEqual([409, 'persona_activa']);
    await t.retirar(TRABAJADOR.id);
    expect(await error(await t.retirar(TRABAJADOR.id))).toEqual([409, 'persona_retirada']);
  });

  it('la ficha de un retirado se ve completa, pero es de solo lectura', async () => {
    const t = await montar();
    await t.retirar(TRABAJADOR.id);
    await t.retirar(CONTRATISTA.id);
    const ficha = await t.leer<TrabajadorDetalle>(`/api/admin/trabajadores/${TRABAJADOR.id}`);
    expect(ficha.situacion).toMatchObject({ situacion: 'retirado', motivoRetiro: MOTIVO, retiradoPor: ADMIN.nombre });
    expect((await t.leer<ContratistaDetalle>(`/api/admin/contratistas/${CONTRATISTA.id}`)).situacion.situacion).toBe('retirado');

    const cambios: readonly [string, string, unknown][] = [
      ['PATCH', `/api/admin/trabajadores/${TRABAJADOR.id}`, { cargo: 'Otro' }],
      ['POST', `/api/admin/trabajadores/${TRABAJADOR.id}/reiniciar`, {}],
      ['POST', `/api/admin/contratistas/${CONTRATISTA.id}/requisitos/cedula/aprobar`, {}],
      ['POST', `/api/admin/contratistas/${CONTRATISTA.id}/certificado`, {}],
      ['POST', `/api/admin/contratistas/${CONTRATISTA.id}/certificado/enviar`, { correos: ['a@b.co'] }],
    ];
    for (const [metodo, ruta, cuerpo] of cambios) {
      expect(await error(await t.pedir(metodo, ruta, t.sst, cuerpo)), ruta).toEqual([409, 'persona_retirada']);
    }
  });

  it('importar o crear con la cédula de un retirado no lo reactiva: pide hacerlo desde su ficha', async () => {
    const t = await montar();
    await t.retirar(TRABAJADOR.id);
    const csv = `cedula;nombre;cargo;tipo\n${TRABAJADOR.cedula};Otro Nombre;Otro;Trabajador\n99887766;Persona Nueva;Auxiliar;Trabajador\n`;
    const res = await t.pedir('POST', '/api/admin/trabajadores/importar', t.sst, { csv });
    expect((await res.json()) as ImportacionResultado).toEqual({
      creados: 1,
      actualizados: 0,
      errores: [{ fila: 2, cedula: TRABAJADOR.cedula, mensaje: 'Está retirada; reactívala desde su ficha.' }],
    });
    expect(t.memoria.trabajadores.find((x) => x.id === TRABAJADOR.id)?.nombre).toBe(TRABAJADOR.nombre);
    expect(t.memoria.situaciones.retirada(TRABAJADOR.id)).toBe(true);

    const alta = { cedula: TRABAJADOR.cedula, nombre: 'Otro Nombre', cargo: '', tipo: 'Trabajador', fechaExpedicion: FECHA };
    expect(await error(await t.pedir('POST', '/api/admin/trabajadores', t.sst, alta))).toEqual([409, 'persona_retirada']);
  });
});
