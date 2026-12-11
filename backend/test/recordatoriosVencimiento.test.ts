import {
  IdentificacionPayloadSchema,
  type BandejaAvisos,
  type ListaTrabajadores,
  type PlazosEmpresa,
  type ProgramaTrabajador,
  type ResumenAdmin,
  type SesionTrabajador,
  type TrabajadorDetalle,
} from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { createServices } from '../src/aplicacion/index.ts';
import { fechaBogota, venceTras } from '../src/dominio/certificados.ts';
import {
  ACT,
  ADMIN,
  CATALOGO,
  CEDULA,
  CEDULA_OTRO,
  CODIGO,
  CODIGO_OTP_VALIDO,
  CONFIG_PRUEBAS,
  CONTRATISTA,
  CURSO,
  CURSO_POLITICAS,
  EMPRESA,
  FECHA,
  FECHA_OTRO,
  OTRA_EMPRESA,
  OTRO_TRABAJADOR,
  PROGRAMA,
  PROGRAMA_CONTRATISTAS,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
  respuestasPara,
  uuid,
  valor,
} from './fakes.ts';

/** Ciclos, vencimiento y tarea diaria (0032). Las condiciones SQL se comprobaron aparte en dev (docs/recordatorios-vencimiento.md). */

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };
const CONSULTA = { id: '66666666-6666-4666-8666-000000000003', empresaId: EMPRESA.id, email: 'consulta@volador.test', nombre: 'Consulta' };
const DIA = 86_400;
const SESION: SesionTrabajador = {
  trabajadorId: TRABAJADOR.id,
  empresaId: TRABAJADOR.empresaId,
  nombre: TRABAJADOR.nombre,
  audiencia: 'trabajador',
};
const PLAZOS = { diasSinAvance: 7, repetirCadaDias: 7, vigenciaMeses: 12, avisoVencimientoDias: 30, refirmarFormatos: true };

function montar() {
  // 2026-12-05, 10:00 a. m. en Bogotá.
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
  const admin = async (email: string = ADMIN.email) => {
    await pedir('POST', '/api/admin/login/solicitar', '', { email });
    return cookieDe(await pedir('POST', '/api/admin/login/verificar', '', { email, codigo: CODIGO_OTP_VALIDO }));
  };
  const ingresar = async (cedula = CEDULA, fechaExpedicion = FECHA) =>
    cookieDe(await pedir('POST', '/api/sst/login', '', { cedula, fechaExpedicion, codigoEmpresa: CODIGO }));
  const leer = async <T>(path: string, cookie: string) => (await (await pedir('GET', path, cookie)).json()) as T;
  const cron = () => services.tareasDiarias.ejecutar();
  const avisosDe = (id: string) => memoria.tareas.avisos.filter((a) => a.trabajadorId === id);
  return { ...memoria, services, reloj, pedir, admin, ingresar, leer, cron, avisosDe };
}

type Prueba = ReturnType<typeof montar>;

/** Hace toda la inducción de la persona en su ciclo actual. */
async function completar(t: Prueba): Promise<ProgramaTrabajador> {
  for (const id of [ACT.formato1, ACT.formato2]) await t.services.programa.completar(SESION, id);
  await t.completarVideo(TRABAJADOR.id, CURSO.id);
  await t.completarVideo(TRABAJADOR.id, CURSO_POLITICAS.id);
  const intento = await t.services.evaluacion.iniciarIntento(SESION, CURSO.id);
  await t.services.evaluacion.enviarRespuestas(SESION, intento.intentoId, respuestasPara(intento, 10));
  await valor(
    t.services.peligros.registrar(
      SESION,
      CURSO.id,
      IdentificacionPayloadSchema.parse({
        cursoId: CURSO.id,
        area: 'Bodega',
        actividad: 'Cargue',
        items: [{ peligroId: CATALOGO[0]?.id, descripcion: 'Ruido alto', nivelPercibido: 'medio', controlSugerido: 'Protección auditiva' }],
      }),
    ),
  );
  return t.services.programa.obtener(SESION);
}

/** Inducción completa y el certificado vencido desde ayer. */
async function vencido(t: Prueba): Promise<string> {
  const { progreso } = await completar(t);
  t.reloj.avanzar(365 * DIA);
  return progreso.certificado.codigo ?? '';
}

describe('cálculo del vencimiento', () => {
  it('el último día es el mismo día N meses después, menos uno (también en meses cortos y bisiestos)', () => {
    expect(venceTras('2026-12-05', 12)).toBe('2027-12-04');
    expect(venceTras('2027-02-28', 12)).toBe('2028-02-27');
    expect(venceTras('2028-02-29', 12)).toBe('2029-02-27');
    expect(venceTras('2026-08-31', 6)).toBe('2027-02-27');
  });

  it('el certificado nuevo lleva la vigencia configurada; cambiarla no toca los ya emitidos', async () => {
    const t = montar();
    await completar(t);
    expect(t.certificados[0]).toMatchObject({ venceEl: '2027-12-04', datos: { vence_el: '2027-12-04' } });

    await t.pedir('PUT', '/api/admin/plazos', await t.admin(), { ...PLAZOS, vigenciaMeses: 6 });
    expect(t.certificados[0]?.venceEl).toBe('2027-12-04');
    const otro = await t.services.certificado.emitir({
      trabajadorId: OTRO_TRABAJADOR.id,
      programa: { id: PROGRAMA.id, nombre: PROGRAMA.nombre, proyecto: PROGRAMA.proyecto },
      cursoId: CURSO.id,
      intento: { id: uuid(1), puntaje: 9, total: 10 },
      requierePeligros: false,
    });
    expect(otro.venceEl).toBe('2027-06-04');
  });

  it('uno emitido sin fecha vence a los 12 meses de emitido, sin cambiar el certificado', async () => {
    const t = montar();
    await completar(t);
    const emitido = t.certificados[0];
    if (!emitido) throw new Error('sin certificado');
    t.certificados[0] = { ...emitido, venceEl: null };
    const antes = structuredClone(t.certificados[0]);

    await t.cron();
    expect(t.certificados[0]).toEqual(antes);
    const publico = await t.services.certificado.verificar(emitido.codigo);
    expect(publico).toMatchObject({ valido: true, venceEl: '2027-12-04' });
    t.reloj.avanzar(365 * DIA);
    expect((await t.services.certificado.verificar(emitido.codigo)).valido).toBe(false);
  });
});

describe('reinducción (ciclos)', () => {
  it('el último día de vigencia sigue completado; al día siguiente vence y se abre el ciclo 2', async () => {
    const t = montar();
    await completar(t);
    t.reloj.avanzar(364 * DIA);
    expect(fechaBogota(t.reloj.ahora())).toBe('2027-12-04');
    expect((await t.cron()).reinducciones).toBe(0);
    expect(t.ciclos.de(TRABAJADOR.id).ciclo).toBe(1);

    t.reloj.avanzar(DIA);
    expect((await t.cron()).reinducciones).toBe(1);
    expect(t.ciclos.de(TRABAJADOR.id).ciclo).toBe(2);
    // Repetir la tarea no abre otro ciclo.
    expect((await t.cron()).reinducciones).toBe(0);
    expect(t.ciclos.de(TRABAJADOR.id).ciclo).toBe(2);
  });

  it('empieza de cero: la evaluación vieja no emite un certificado nuevo y el anterior queda intacto', async () => {
    const t = montar();
    await vencido(t);
    const anterior = structuredClone(t.certificados);
    const intentosAntes = structuredClone(t.intentos);
    await t.cron();

    const programa = await t.services.programa.obtener(SESION);
    expect(programa.progreso.completadas).toBe(0);
    expect(programa.progreso.certificado).toMatchObject({ disponible: false, codigo: null });
    // Con todo lo demás hecho, sin repetir la evaluación no hay certificado.
    for (const id of [ACT.formato1, ACT.formato2]) await t.services.programa.completar(SESION, id);
    await t.completarVideo(TRABAJADOR.id, CURSO.id);
    await t.completarVideo(TRABAJADOR.id, CURSO_POLITICAS.id);
    expect((await t.services.programa.obtener(SESION)).progreso.certificado.disponible).toBe(false);
    expect(t.certificados).toEqual(anterior);
    expect(t.intentos).toEqual(intentosAntes);
  });

  it('al completarla se emite otro certificado; el primero sigue descargable y verificable como vencido', async () => {
    const t = montar();
    const primero = await vencido(t);
    const anterior = structuredClone(t.certificados[0]);
    await t.cron();
    const programa = await completar(t);

    expect(t.certificados).toHaveLength(2);
    expect(t.certificados[0]).toEqual(anterior);
    const segundo = programa.progreso.certificado.codigo ?? '';
    expect(segundo).not.toBe(primero);
    expect(await t.services.certificado.verificar(primero)).toMatchObject({ valido: false, venceEl: '2027-12-04' });
    expect(await t.services.certificado.verificar(segundo)).toMatchObject({ valido: true, venceEl: '2028-12-04' });
    expect((await t.services.certificado.pdfDelDueno(SESION, primero)).contenido.byteLength).toBeGreaterThan(0);

    const detalle = await t.leer<TrabajadorDetalle>(`/api/admin/trabajadores/${TRABAJADOR.id}`, await t.admin());
    expect(detalle).toMatchObject({ estado: 'completado', certificado: { codigo: segundo, venceEl: '2028-12-04' } });
    expect(detalle.certificadosAnteriores.map((c) => c.codigo)).toEqual([primero]);
  });

  it.each([
    [true, 0],
    [false, 1],
  ])('con "volver a firmar los formatos" en %s, cuentan %i formatos ya firmados', async (refirmarFormatos, cuentan) => {
    const t = montar();
    const firmar = () =>
      t.repos.formatos.crearRespuesta({
        trabajadorId: TRABAJADOR.id,
        formatoId: uuid(77),
        datos: {},
        firmaPath: null,
        pdfPath: 'x.pdf',
        enviadoAt: t.reloj.ahora().toISOString(),
        ipHash: 'h',
        userAgent: 'prueba',
        hashSha256: 'a'.repeat(64),
      });
    await firmar();
    await t.pedir('PUT', '/api/admin/plazos', await t.admin(), { ...PLAZOS, refirmarFormatos });
    await vencido(t);
    await t.cron();
    expect(await t.repos.formatos.listEnviados(TRABAJADOR.id)).toHaveLength(cuentan);
    // Lo firmado antes se conserva; se puede volver a firmar una vez en el ciclo nuevo.
    expect(await firmar()).not.toBe('duplicada');
    expect(await firmar()).toBe('duplicada');
    expect(t.formatosRespuestas).toHaveLength(2);
  });

  it('sigue abriendo en la versión publicada del programa', async () => {
    const t = montar();
    await vencido(t);
    const borrador = await t.repos.contenido.borradorPrograma(EMPRESA.id, 'trabajador', ADMIN.id);
    await t.repos.contenido.publicarPrograma(borrador, ADMIN.id);
    await t.cron();
    expect(await t.repos.programas.findInscripcion(TRABAJADOR.id, 'trabajador')).toBe(borrador);
  });

  it('un contratista recibe los avisos de vencimiento, pero no se le abre reinducción', async () => {
    const t = montar();
    await t.services.certificado.emitir({
      trabajadorId: CONTRATISTA.id,
      programa: { id: PROGRAMA_CONTRATISTAS.id, nombre: PROGRAMA_CONTRATISTAS.nombre, proyecto: null },
      cursoId: CURSO.id,
      intento: { id: uuid(1), puntaje: 90, total: 100 },
      requierePeligros: false,
      ingreso: { vigenciaMeses: 1, empresaContratista: null },
    });
    t.reloj.avanzar(60 * DIA);
    expect((await t.cron()).reinducciones).toBe(0);
    expect(t.ciclos.de(CONTRATISTA.id).ciclo).toBe(1);
    expect(t.avisosDe(CONTRATISTA.id).find((a) => a.evento === 'certificado_vencido')).toMatchObject({ enlace: '/contratistas' });
  });
});

describe('avisos de vencimiento', () => {
  it('avisa a la persona y a SST con 30 días de anticipación y al vencer, una sola vez cada uno', async () => {
    const t = montar();
    await completar(t);
    const deVencimiento = () => t.avisosDe(TRABAJADOR.id).filter((a) => a.evento.startsWith('certificado'));
    const campana = () => t.notificaciones.bandeja.filter((n) => n.adminId === ADMIN.id && n.evento.startsWith('certificado_ven'));
    const porVencer = () => t.notificaciones.bandeja.filter((n) => n.adminId === ADMIN.id && n.evento === 'certificado_por_vencer');

    t.reloj.avanzar(333 * DIA); // 2027-11-03: faltan 31 días.
    await t.cron();
    expect(deVencimiento()).toEqual([]);

    t.reloj.avanzar(DIA);
    await t.cron();
    await t.cron();
    t.reloj.avanzar(DIA);
    await t.cron();
    expect(deVencimiento()).toHaveLength(1);
    expect(deVencimiento()[0]).toMatchObject({ evento: 'certificado_por_vencer', enlace: '/sst' });
    expect(deVencimiento()[0]?.mensaje).toContain('vence el 04/12/2027');
    expect(porVencer()).toHaveLength(1);
    expect(porVencer()[0]?.mensaje).toContain('04/12/2027');

    t.reloj.avanzar(60 * DIA);
    await t.cron();
    await t.cron();
    expect(deVencimiento().map((a) => a.evento)).toEqual(['certificado_por_vencer', 'certificado_vencido']);
    expect(campana()).toHaveLength(1);
  });

  it('el panel cuenta y filtra por vencer y vencidos, y la exportación dice "Vencido"', async () => {
    const t = montar();
    await completar(t);
    t.reloj.avanzar(340 * DIA);
    let admin = await t.admin();
    expect(await t.leer<ResumenAdmin>('/api/admin/resumen', admin)).toMatchObject({ completados: 1, porVencer: 1, vencidos: 0 });
    const filas = async (estado: string) => (await t.leer<ListaTrabajadores>(`/api/admin/trabajadores?estado=${estado}`, admin)).filas;
    expect((await filas('por_vencer')).map((f) => f.cedula)).toEqual([CEDULA]);

    t.reloj.avanzar(60 * DIA);
    admin = await t.admin();
    // Vencido antes y después de que la tarea abra la reinducción.
    for (const _ of [1, 2]) {
      expect(await t.leer<ResumenAdmin>('/api/admin/resumen', admin)).toMatchObject({ completados: 0, porVencer: 0, vencidos: 1 });
      expect(await filas('vencido')).toMatchObject([{ cedula: CEDULA, certificadoVenceEl: '2027-12-04' }]);
      expect((await t.leer<TrabajadorDetalle>(`/api/admin/trabajadores/${TRABAJADOR.id}`, admin)).estado).toBe('vencido');
      await t.cron();
    }
    expect((await filas('vencido'))[0]?.ciclo).toBe(2);
    const csv = await (await t.pedir('GET', '/api/admin/exportar/cumplimiento.csv', admin)).text();
    expect(csv.split('\r\n').find((l) => l.startsWith(CEDULA))).toContain(';Vencido;');
  });
});

describe('recordatorios de pendientes', () => {
  const recordatorios = (t: Prueba, id = TRABAJADOR.id) => t.avisosDe(id).filter((a) => a.evento === 'recordatorio_pendientes');

  it('sale a los N días sin avance, no se duplica el mismo día y se repite cada 7 mientras no avance', async () => {
    const t = montar();
    await t.services.programa.completar(SESION, ACT.formato1);
    t.reloj.avanzar(6 * DIA);
    await t.cron();
    expect(recordatorios(t)).toHaveLength(0);

    t.reloj.avanzar(DIA);
    await t.cron();
    await t.cron();
    expect(recordatorios(t)).toHaveLength(1);
    expect(recordatorios(t)[0]?.mensaje).toContain('Llevas 7 días sin avanzar');
    const campana = t.notificaciones.bandeja.filter((n) => n.evento === 'inscripcion_estancada' && n.entidadId === TRABAJADOR.id);
    // Solo a los admins de rol sst de la empresa (no al de consulta).
    expect(campana.map((n) => n.adminId)).toEqual([ADMIN.id]);

    t.reloj.avanzar(6 * DIA);
    await t.cron();
    expect(recordatorios(t)).toHaveLength(1);
    t.reloj.avanzar(DIA);
    await t.cron();
    expect(recordatorios(t)).toHaveLength(2);

    // Al avanzar, la cuenta empieza de nuevo.
    await t.services.programa.completar(SESION, ACT.formato2);
    t.reloj.avanzar(6 * DIA);
    await t.cron();
    expect(recordatorios(t)).toHaveLength(2);
    t.reloj.avanzar(DIA);
    await t.cron();
    expect(recordatorios(t)).toHaveLength(3);
  });

  it('no le llega a quien ya completó, a las personas retiradas ni a las de prueba', async () => {
    const t = montar();
    await completar(t);
    await t.repos.situaciones.marcarPrueba(OTRO_TRABAJADOR.id, EMPRESA.id, true);
    await t.repos.situaciones.retirar(CONTRATISTA.id, EMPRESA.id, { fecha: '2026-12-05', motivo: 'Fin', adminId: ADMIN.id });
    t.reloj.avanzar(30 * DIA);
    expect(await t.cron()).toMatchObject({ recordatorios: 0 });
    expect(t.avisosDe(OTRO_TRABAJADOR.id)).toEqual([]);

    await t.repos.situaciones.marcarPrueba(OTRO_TRABAJADOR.id, EMPRESA.id, false);
    await t.repos.situaciones.reactivar(CONTRATISTA.id, EMPRESA.id);
    expect(await t.cron()).toMatchObject({ recordatorios: 2 });
    expect(recordatorios(t, CONTRATISTA.id)[0]?.enlace).toBe('/contratistas');
  });

  it.each(['retirada', 'de prueba'])('una persona %s no recibe avisos de vencimiento ni reinducción', async (caso) => {
    const t = montar();
    await vencido(t);
    if (caso === 'retirada') {
      await t.repos.situaciones.retirar(TRABAJADOR.id, EMPRESA.id, { fecha: '2027-01-01', motivo: 'Fin', adminId: ADMIN.id });
    } else {
      await t.repos.situaciones.marcarPrueba(TRABAJADOR.id, EMPRESA.id, true);
    }
    expect(await t.cron()).toMatchObject({ vencimientos: 0, reinducciones: 0 });
    expect(t.avisosDe(TRABAJADOR.id)).toEqual([]);
    expect(t.ciclos.de(TRABAJADOR.id).ciclo).toBe(1);
  });

  it('con la regla apagada la campana calla, pero la persona recibe su recordatorio', async () => {
    const t = montar();
    const i = t.notificaciones.reglas.findIndex((r) => r.empresaId === EMPRESA.id && r.evento === 'inscripcion_estancada');
    const regla = t.notificaciones.reglas[i];
    if (regla) t.notificaciones.reglas[i] = { ...regla, activa: false };
    await t.cron();
    expect(recordatorios(t)).toHaveLength(1);
    expect(t.notificaciones.bandeja.filter((n) => n.evento === 'inscripcion_estancada')).toEqual([]);
  });

  it('una empresa que falla no deja sin avisos a las demás', async () => {
    const t = montar();
    t.tareas.fallanEmpresas.add(OTRA_EMPRESA.id);
    expect(await t.cron()).toMatchObject({ fallidas: 1, recordatorios: 3 });
  });
});

describe('bandeja de la persona', () => {
  it('solo ve y marca los suyos; otra persona recibe 404', async () => {
    const t = montar();
    await t.cron();
    const cookie = await t.ingresar();
    const bandeja = await t.leer<BandejaAvisos>('/api/sst/avisos', cookie);
    expect(bandeja).toMatchObject({ noLeidos: 1, items: [{ evento: 'recordatorio_pendientes', leidoEn: null }] });
    const id = bandeja.items[0]?.id ?? '';

    const ajena = await t.ingresar(CEDULA_OTRO, FECHA_OTRO);
    expect((await t.pedir('POST', `/api/sst/avisos/${id}/leer`, ajena, {})).status).toBe(404);
    const leida = (await (await t.pedir('POST', `/api/sst/avisos/${id}/leer`, cookie, {})).json()) as BandejaAvisos;
    expect(leida.noLeidos).toBe(0);
    expect(await (await t.pedir('POST', '/api/sst/avisos/leer-todos', ajena, {})).json()).toMatchObject({ noLeidos: 0 });
  });

  it('exige sesión y la audiencia de la ruta', async () => {
    const t = montar();
    expect((await t.pedir('GET', '/api/sst/avisos')).status).toBe(401);
    expect((await t.pedir('GET', '/api/contratistas/avisos', await t.ingresar())).status).toBe(403);
  });
});

describe('plazos del panel', () => {
  it('el rol sst los cambia y cada cambio queda en audit_log con antes y después', async () => {
    const t = montar();
    const admin = await t.admin();
    expect(await t.leer<PlazosEmpresa>('/api/admin/plazos', admin)).toEqual({ ...PLAZOS, actualizadoEn: null });
    const nuevos = { ...PLAZOS, diasSinAvance: 3, repetirCadaDias: 2, refirmarFormatos: false };
    const previas = t.auditoria.length;
    const res = await t.pedir('PUT', '/api/admin/plazos', admin, nuevos);
    expect(await res.json()).toMatchObject(nuevos);

    const cambios = t.auditoria.slice(previas);
    expect(cambios.map((c) => c.accion)).toEqual(['notificacion_regla_actualizada', 'plazos_actualizados']);
    expect(cambios[0]?.detalle).toMatchObject({ antes: '{"dias":7}', despues: '{"dias":3}' });
    expect(JSON.stringify(cambios[1]?.detalle)).toContain('refirmarFormatos');
    // Guardar lo mismo no deja rastro.
    await t.pedir('PUT', '/api/admin/plazos', admin, nuevos);
    expect(t.auditoria).toHaveLength(previas + 2);

    // La tarea usa los plazos nuevos.
    await t.services.programa.completar(SESION, ACT.formato1);
    for (const dias of [3, 1, 1]) {
      t.reloj.avanzar(dias * DIA);
      await t.cron();
    }
    expect(t.avisosDe(TRABAJADOR.id).map((a) => a.dia)).toEqual(['2026-12-08', '2026-12-10']);
  });

  it('el rol consulta recibe 403 y los valores fuera de rango, 400', async () => {
    const t = montar();
    const consulta = await t.admin(CONSULTA.email);
    expect((await t.pedir('GET', '/api/admin/plazos', consulta)).status).toBe(403);
    expect((await t.pedir('PUT', '/api/admin/plazos', consulta, PLAZOS)).status).toBe(403);
    expect(t.tareas.ajustes.size).toBe(0);

    const admin = await t.admin();
    for (const malo of [
      { diasSinAvance: 0 },
      { repetirCadaDias: 91 },
      { vigenciaMeses: 61 },
      { vigenciaMeses: 1, avisoVencimientoDias: 30 },
    ]) {
      expect((await t.pedir('PUT', '/api/admin/plazos', admin, { ...PLAZOS, ...malo })).status).toBe(400);
    }
    expect((await t.pedir('GET', '/api/admin/plazos')).status).toBe(401);
  });
});
