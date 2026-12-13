import type { AvisoTrabajador, PlazoCapacitacionEmpresa, PlazoPersona } from '@volador/shared';
import { ConfigPlazoCapacitacion, calcularFechaLimite, estadoPlazo, fechaDeIso, isoDeFecha } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { createServices } from '../src/aplicacion/index.ts';
import {
  ADMIN,
  CEDULA,
  CODIGO,
  CODIGO_OTP_VALIDO,
  CONFIG_PRUEBAS,
  EMPRESA,
  FECHA,
  OTRO_TRABAJADOR,
  PROGRAMA,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
} from './fakes.ts';

const DIA = 86_400;
const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };
const CONSULTA = { id: '66666666-6666-4666-8666-000000000003', empresaId: EMPRESA.id, email: 'consulta@volador.test', nombre: 'Consulta' };
const PLAZO = '/api/admin/plazos/capacitacion';
const deTrabajador = (id: string) => `/api/admin/trabajadores/${id}/plazo`;

describe('reglas puras del plazo (Bogotá)', () => {
  const fecha = fechaDeIso('2026-12-20');
  const estado = (instante: string, completado = false) => estadoPlazo(fecha, completado, new Date(instante), 3);

  it('la fecha límite cuenta desde el día de la inscripción en Bogotá', () => {
    expect(calcularFechaLimite(new Date('2026-12-13T15:00:00Z'), null)).toBeNull();
    // 04:59 UTC del 13 = 23:59 del 12 en Bogotá.
    expect(isoDeFecha(calcularFechaLimite(new Date('2026-12-13T04:59:00Z'), 20) ?? new Date(0))).toBe('2027-01-01');
    expect(isoDeFecha(calcularFechaLimite(new Date('2026-12-13T05:00:00Z'), 20) ?? new Date(0))).toBe('2027-01-02');
    expect(isoDeFecha(calcularFechaLimite(new Date('2026-12-13T15:00:00Z'), 1) ?? new Date(0))).toBe('2026-12-14');
  });

  it('límites: en tiempo, por vencer desde el aviso, el último día completo y vencido al día siguiente', () => {
    expect(estado('2026-12-16T17:00:00Z')).toBe('en_tiempo'); // faltan 4
    expect(estado('2026-12-17T05:00:00Z')).toBe('por_vencer'); // faltan 3 (00:00 Bogotá)
    expect(estado('2026-12-17T04:59:00Z')).toBe('en_tiempo'); // 23:59 del 16 en Bogotá
    expect(estado('2026-12-21T04:59:59Z')).toBe('por_vencer'); // 23:59:59 del 20 en Bogotá: aún es el día límite
    expect(estado('2026-12-21T05:00:00Z')).toBe('vencido'); // 00:00 del 21 en Bogotá
  });

  it('completado gana sobre vencido; sin fecha = sin plazo', () => {
    expect(estado('2027-03-01T12:00:00Z', true)).toBe('completado');
    expect(estadoPlazo(null, false, new Date(), 3)).toBe('sin_plazo');
    expect(estadoPlazo(null, true, new Date(), 3)).toBe('completado');
  });

  it('el aviso debe ser antes del plazo; sin plazo, cualquier aviso válido', () => {
    expect(ConfigPlazoCapacitacion.safeParse({ diasParaCompletar: 20, avisoDiasAntes: 3 }).success).toBe(true);
    expect(ConfigPlazoCapacitacion.safeParse({ diasParaCompletar: 3, avisoDiasAntes: 3 }).success).toBe(false);
    expect(ConfigPlazoCapacitacion.safeParse({ diasParaCompletar: null, avisoDiasAntes: 30 }).success).toBe(true);
    expect(ConfigPlazoCapacitacion.safeParse({ diasParaCompletar: 366, avisoDiasAntes: 3 }).success).toBe(false);
  });
});

async function montar() {
  // 10:00 a. m. en Bogotá del 13 de diciembre.
  const reloj = relojEn('2026-12-13T15:00:00.000Z');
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
  const sst = await ingresarAdmin(ADMIN.email);
  const consulta = await ingresarAdmin(CONSULTA.email);
  const configurar = (cuerpo: unknown, cookie = sst) => pedir('PUT', PLAZO, cookie, cuerpo);
  /** El trabajador entra al recorrido: ahí queda inscrito (y su fecha límite fijada). */
  const entrarTrabajador = async () => {
    const cookie = cookieDe(await pedir('POST', '/api/sst/login', '', { cedula: CEDULA, fechaExpedicion: FECHA, codigoEmpresa: CODIGO }));
    expect((await pedir('GET', '/api/sst/programa', cookie)).status).toBe(200);
    return cookie;
  };
  /** Con sesión nueva: avanzar el reloj días vence las anteriores. */
  const plazoDe = async (id = TRABAJADOR.id) =>
    (await (await pedir('GET', deTrabajador(id), await ingresarAdmin(ADMIN.email))).json()) as PlazoPersona;
  const avisosDe = (id: string) => memoria.repos.avisos.listar(id, 50) as Promise<AvisoTrabajador[]>;
  const auditadas = (accion: string) => memoria.auditoria.filter((a) => a.accion === accion);
  return { memoria, services, reloj, pedir, sst, consulta, ingresarAdmin, configurar, entrarTrabajador, plazoDe, avisosDe, auditadas };
}

describe('configuración del plazo (Plazos, solo sst)', () => {
  it('sst → 200 con antes y después en audit_log; consulta → 403 sin cambios; aviso ≥ plazo → 400', async () => {
    const m = await montar();
    const ok = await m.configurar({ diasParaCompletar: 20, avisoDiasAntes: 3 });
    expect(ok.status).toBe(200);
    expect((await ok.json()) as PlazoCapacitacionEmpresa).toMatchObject({
      diasParaCompletar: 20,
      avisoDiasAntes: 3,
      pendientesSinFecha: 0,
    });
    expect(m.auditadas('plazo_capacitacion_actualizado').map((a) => a.detalle)).toEqual([
      { antes: '{"diasParaCompletar":null,"avisoDiasAntes":3}', despues: '{"diasParaCompletar":20,"avisoDiasAntes":3}' },
    ]);

    expect((await m.configurar({ diasParaCompletar: 5, avisoDiasAntes: 2 }, m.consulta)).status).toBe(403);
    expect((await m.pedir('GET', PLAZO, m.consulta)).status).toBe(403);
    const invalida = await m.configurar({ diasParaCompletar: 5, avisoDiasAntes: 5 });
    expect(invalida.status).toBe(400);
    expect(m.auditadas('plazo_capacitacion_actualizado')).toHaveLength(1);
  });

  it('una inscripción nueva queda con su fecha límite, y cambiar la configuración no la mueve', async () => {
    const m = await montar();
    await m.configurar({ diasParaCompletar: 20, avisoDiasAntes: 3 });
    await m.entrarTrabajador();
    expect(await m.plazoDe()).toEqual({ fechaLimite: '2027-01-02', diasRestantes: 20, estado: 'en_tiempo' });

    await m.configurar({ diasParaCompletar: 60, avisoDiasAntes: 10 });
    expect((await m.plazoDe()).fechaLimite).toBe('2027-01-02');
  });

  it('"Aplicar plazo" a las pendientes sin fecha: hoy + días, solo a ellas, con audit_log', async () => {
    const m = await montar();
    await m.entrarTrabajador(); // inscrito sin plazo configurado
    await m.configurar({ diasParaCompletar: 10, avisoDiasAntes: 3 });
    expect(((await (await m.pedir('GET', PLAZO, m.sst)).json()) as PlazoCapacitacionEmpresa).pendientesSinFecha).toBe(1);

    const res = await m.pedir('POST', `${PLAZO}/aplicar`, m.sst, {});
    expect(await res.json()).toEqual({ personas: 1, fechaLimite: '2026-12-23' });
    expect(m.auditadas('aplicar_plazo_pendientes').map((a) => a.detalle)).toEqual([{ personas: 1, dias: 10, fechaLimite: '2026-12-23' }]);
    expect((await m.plazoDe()).fechaLimite).toBe('2026-12-23');
    expect(((await (await m.pedir('GET', PLAZO, m.sst)).json()) as PlazoCapacitacionEmpresa).pendientesSinFecha).toBe(0);
  });

  it('aplicar sin plazo configurado → 409', async () => {
    const m = await montar();
    const res = await m.pedir('POST', `${PLAZO}/aplicar`, m.sst, {});
    expect([res.status, ((await res.json()) as { codigo: string }).codigo]).toEqual([409, 'sin_plazo_configurado']);
  });
});

describe('ficha: ver y ampliar el plazo', () => {
  it('ampliar audita antes y después; fecha no posterior a hoy → 400; consulta → 403', async () => {
    const m = await montar();
    await m.configurar({ diasParaCompletar: 5, avisoDiasAntes: 2 });
    await m.entrarTrabajador();
    const url = deTrabajador(TRABAJADOR.id);

    expect((await m.pedir('POST', url, m.sst, { fechaLimite: '2026-12-13' })).status).toBe(400);
    expect((await m.pedir('POST', url, m.consulta, { fechaLimite: '2027-01-15' })).status).toBe(403);
    // Consulta sí puede verlo (no es un dato sensible).
    expect((await m.pedir('GET', url, m.consulta)).status).toBe(200);

    const res = await m.pedir('POST', url, m.sst, { fechaLimite: '2027-01-15' });
    expect(await res.json()).toEqual({ fechaLimite: '2027-01-15', diasRestantes: 33, estado: 'en_tiempo' });
    const [fila] = m.auditadas('ampliar_plazo');
    expect(fila).toMatchObject({ entidad: 'persona', entidadId: TRABAJADOR.id });
    expect(fila?.detalle).toEqual({ antes: '{"fechaLimite":"2026-12-18"}', despues: '{"fechaLimite":"2027-01-15"}' });
  });

  it('sin inscripción → 409 al ampliar y "sin plazo" al verla', async () => {
    const m = await montar();
    expect(await m.plazoDe(OTRO_TRABAJADOR.id)).toEqual({ fechaLimite: null, diasRestantes: null, estado: 'sin_plazo' });
    const res = await m.pedir('POST', deTrabajador(OTRO_TRABAJADOR.id), m.sst, { fechaLimite: '2027-01-15' });
    expect([res.status, ((await res.json()) as { codigo: string }).codigo]).toEqual([409, 'sin_inscripcion']);
  });
});

describe('aviso a la persona (tarea diaria) y resumen del panel', () => {
  it('el cron crea UN aviso al entrar en por vencer y otro al vencer, aunque corra dos veces el mismo día', async () => {
    const m = await montar();
    await m.configurar({ diasParaCompletar: 5, avisoDiasAntes: 2 });
    await m.entrarTrabajador(); // vence el 18
    await m.services.tareasDiarias.ejecutar();
    expect((await m.avisosDe(TRABAJADOR.id)).filter((a) => a.evento.startsWith('plazo_'))).toEqual([]);

    m.reloj.avanzar(3 * DIA); // 16: faltan 2
    expect((await m.services.tareasDiarias.ejecutar()).plazos).toBe(1);
    expect((await m.services.tareasDiarias.ejecutar()).plazos).toBe(0);
    const porVencer = (await m.avisosDe(TRABAJADOR.id)).filter((a) => a.evento === 'plazo_por_vencer');
    expect(porVencer.map((a) => a.mensaje)).toEqual([expect.stringContaining('Te quedan 2 días para terminar')]);
    expect(porVencer[0]?.mensaje).toContain('(fecha límite 18/12/2026)');
    expect(await (await m.pedir('GET', '/api/sst/plazo', await m.entrarTrabajador())).json()).toEqual({
      fechaLimite: '2026-12-18',
      diasRestantes: 2,
      estado: 'por_vencer',
    });
    const consulta = await m.ingresarAdmin(CONSULTA.email);
    expect(await (await m.pedir('GET', `${PLAZO}/resumen`, consulta)).json()).toEqual({ porVencer: 1, vencidos: 0 });

    m.reloj.avanzar(3 * DIA); // 19: vencido
    await m.services.tareasDiarias.ejecutar();
    await m.services.tareasDiarias.ejecutar();
    const vencidos = (await m.avisosDe(TRABAJADOR.id)).filter((a) => a.evento === 'plazo_vencido');
    expect(vencidos.map((a) => a.mensaje)).toEqual([expect.stringContaining('venció el 18/12/2026. Termínala lo antes posible.')]);
    const sst = await m.ingresarAdmin(ADMIN.email);
    expect(await (await m.pedir('GET', `${PLAZO}/resumen`, sst)).json()).toEqual({ porVencer: 0, vencidos: 1 });
    const lista = (await (await m.pedir('GET', '/api/admin/trabajadores?estado=plazo_vencido', sst)).json()) as { filas: { id: string }[] };
    expect(lista.filas.map((f) => f.id)).toEqual([TRABAJADOR.id]);
  });

  it('retirados y cuentas de prueba no reciben avisos ni cuentan como vencidos', async () => {
    const m = await montar();
    await m.configurar({ diasParaCompletar: 5, avisoDiasAntes: 2 });
    await m.entrarTrabajador();
    await m.memoria.repos.situaciones.marcarPrueba(TRABAJADOR.id, EMPRESA.id, true);
    m.reloj.avanzar(10 * DIA);
    await m.services.tareasDiarias.ejecutar();
    expect((await m.avisosDe(TRABAJADOR.id)).filter((a) => a.evento.startsWith('plazo_'))).toEqual([]);
    expect(await m.memoria.repos.plazoCapacitacion.resumen(EMPRESA.id)).toEqual({ porVencer: 0, vencidos: 0 });

    await m.memoria.repos.situaciones.marcarPrueba(TRABAJADOR.id, EMPRESA.id, false);
    await m.memoria.repos.situaciones.retirar(TRABAJADOR.id, EMPRESA.id, { fecha: '2026-12-20', motivo: 'Fin', adminId: ADMIN.id });
    await m.services.tareasDiarias.ejecutar();
    expect((await m.avisosDe(TRABAJADOR.id)).filter((a) => a.evento.startsWith('plazo_'))).toEqual([]);
    expect(await m.memoria.repos.plazoCapacitacion.resumen(EMPRESA.id)).toEqual({ porVencer: 0, vencidos: 0 });
  });

  it('quien completa no recibe avisos aunque la fecha haya pasado', async () => {
    const m = await montar();
    await m.configurar({ diasParaCompletar: 5, avisoDiasAntes: 2 });
    await m.entrarTrabajador();
    const actividades = PROGRAMA.secciones.flatMap((s) => s.actividades);
    await m.memoria.repos.programas.guardarProgreso(
      actividades.map((a) => ({
        trabajadorId: TRABAJADOR.id,
        actividadId: a.id,
        estado: 'completada',
        completadaAt: m.reloj.ahora().toISOString(),
      })),
    );
    m.reloj.avanzar(10 * DIA);
    await m.services.tareasDiarias.ejecutar();
    expect((await m.avisosDe(TRABAJADOR.id)).filter((a) => a.evento.startsWith('plazo_'))).toEqual([]);
    expect((await m.plazoDe()).estado).toBe('completado');
  });
});
