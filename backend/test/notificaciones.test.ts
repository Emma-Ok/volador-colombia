import { readFileSync } from 'node:fs';
import {
  ActualizacionReglaSchema,
  EVENTOS_NOTIFICACION,
  IdentificacionPayloadSchema,
  SEDE_SIN_REGISTRAR,
  erroresPlantilla,
  renderizarPlantilla,
  variablesDePlantilla,
  type ListaNotificaciones,
  type ReglasNotificacion,
  type SesionTrabajador,
} from '@volador/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import { createServices } from '../src/aplicacion/index.ts';
import { destinatariosDe, valoresPlantilla } from '../src/dominio/notificaciones.ts';
import {
  ADMIN,
  ADMIN_OTRA_EMPRESA,
  CATALOGO,
  CODIGO_OTP_VALIDO,
  CONFIG_PRUEBAS,
  CURSO,
  EMPRESA,
  OTRO_TRABAJADOR,
  PROGRAMA,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
  respuestasPara,
  valor,
} from './fakes.ts';
import { REGLAS_POR_DEFECTO } from './fakesNotificaciones.ts';

const SESION: SesionTrabajador = {
  trabajadorId: TRABAJADOR.id,
  empresaId: TRABAJADOR.empresaId,
  nombre: TRABAJADOR.nombre,
  audiencia: 'trabajador',
};
const SESION_OTRO: SesionTrabajador = { ...SESION, trabajadorId: OTRO_TRABAJADOR.id, nombre: OTRO_TRABAJADOR.nombre };
const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };

/** Segundo responsable SST y un admin de consulta de la misma empresa. */
const SST_2 = { id: '66666666-6666-4666-8666-000000000002', empresaId: EMPRESA.id, email: 'sst2@volador.test', nombre: 'Segundo SST' };
const CONSULTA = { id: '66666666-6666-4666-8666-000000000003', empresaId: EMPRESA.id, email: 'consulta@volador.test', nombre: 'Consulta' };

/** Identificación con datos libres del trabajador (área, descripción, control): nunca deben salir en el aviso. */
const PELIGROS = IdentificacionPayloadSchema.parse({
  cursoId: CURSO.id,
  area: 'Frente 3, torre B',
  actividad: 'Armado de formaleta',
  observaciones: 'Dolor lumbar desde ayer',
  items: [{ peligroId: CATALOGO[0]?.id ?? '', nivelPercibido: 'alto', descripcion: 'Mezcladora a 2 m', controlSugerido: 'Tapones' }],
});

function montar() {
  const reloj = relojEn('2026-12-05T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  memoria.admins.push({ ...SST_2, rol: 'sst' }, { ...CONSULTA, rol: 'consulta' });
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  const app = createApp(() => services);
  const request = (path: string, init?: RequestInit) => app.request(path, init, ENV);
  async function cookieDe(email: string): Promise<string> {
    const json = (body: unknown) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    await request('/api/admin/login/solicitar', json({ email }));
    const res = await request('/api/admin/login/verificar', json({ email, codigo: CODIGO_OTP_VALIDO }));
    return (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  }
  const enviar = (cookie: string, method: string, body: unknown = {}) => ({
    method,
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify(body),
  });
  /** Reporte de peligros del trabajador 1 (dispara `reporte_riesgo_nuevo`). */
  async function reportarPeligros() {
    await memoria.aprobarEvaluacion(TRABAJADOR.id, CURSO.id);
    return valor(services.peligros.registrar(SESION, CURSO.id, PELIGROS));
  }
  return { ...memoria, reloj, services, request, cookieDe, enviar, reportarPeligros };
}

afterEach(() => {
  vi.restoreAllMocks();
});

// ── Plantillas (shared) ─────────────────────────────────────────────────────────────────────────────────────

describe('plantillas de notificación', () => {
  it('cada evento solo admite sus variables; sin cédula ni datos de salud', () => {
    expect(erroresPlantilla('reporte_riesgo_nuevo', '{nombre} ({sede}) reportó en {curso}')).toEqual([]);
    expect(erroresPlantilla('certificado_emitido', '{nombre} completó {programa}')).toEqual([]);
    expect(erroresPlantilla('inscripcion_estancada', '{nombre}: {dias} días sin avanzar en {programa}')).toEqual([]);

    const [error] = erroresPlantilla('reporte_riesgo_nuevo', '{nombre} {cedula} {diagnostico}');
    expect(error).toContain('{cedula}, {diagnostico}');
    expect(error).toContain('{nombre}, {sede}, {curso}');
    // Una variable válida en otro evento tampoco sirve aquí.
    expect(erroresPlantilla('formato_firmado', 'Curso {curso}')).toHaveLength(1);
    expect(erroresPlantilla('reporte_riesgo_nuevo', 'Hola {nombre')).toEqual(['Hay una llave { o } sin cerrar.']);
    expect(variablesDePlantilla('{ nombre } y {nombre} en {sede}')).toEqual(['nombre', 'sede']);
  });

  it('render: reemplaza, compacta espacios, deja vacía la variable desconocida y recorta', () => {
    const valores = { nombre: 'Ana Ruiz', sede: 'Bogotá', curso: 'Alturas' };
    expect(renderizarPlantilla('{nombre}  ({sede}) en {curso}.', valores, 300)).toBe('Ana Ruiz (Bogotá) en Alturas.');
    expect(renderizarPlantilla('{nombre} {inventada}', valores, 300)).toBe('Ana Ruiz');
    const largo = renderizarPlantilla('{nombre} '.repeat(40), valores, 50);
    expect(largo.length).toBeLessThanOrEqual(50);
    expect(largo.endsWith('…')).toBe(true);
  });

  it('el esquema de actualización rechaza variables inválidas, destinatarios y parámetros incoherentes', () => {
    const base = {
      evento: 'reporte_riesgo_nuevo',
      activa: true,
      prioridad: 'alta',
      tituloPlantilla: 'Reporte de {nombre}',
      mensajePlantilla: '{nombre} reportó en {curso}',
      parametros: {},
      destinatarios: 'todos_sst',
      adminsDestino: [],
    } as const;
    expect(ActualizacionReglaSchema.safeParse(base).success).toBe(true);

    const malas = ActualizacionReglaSchema.safeParse({ ...base, tituloPlantilla: 'EPS de {nombre}: {eps}' });
    expect(malas.success).toBe(false);
    expect(malas.error?.issues.map((i) => i.path.join('.'))).toEqual(['tituloPlantilla']);

    const sinAdmins = ActualizacionReglaSchema.safeParse({ ...base, destinatarios: 'especificos' });
    expect(sinAdmins.error?.issues[0]?.path).toEqual(['adminsDestino']);
    const conDias = ActualizacionReglaSchema.safeParse({ ...base, parametros: { dias: 3 } });
    expect(conDias.error?.issues[0]?.path).toEqual(['parametros', 'dias']);
    const estancada = { ...base, evento: 'inscripcion_estancada', mensajePlantilla: '{nombre}: {dias} días' } as const;
    expect(ActualizacionReglaSchema.safeParse(estancada).success).toBe(false);
    expect(ActualizacionReglaSchema.safeParse({ ...estancada, parametros: { dias: 10 } }).success).toBe(true);
    expect(ActualizacionReglaSchema.safeParse({ ...estancada, parametros: { dias: 91 } }).success).toBe(false);
  });

  it('las reglas por defecto (migración 0041) son válidas, cubren los 9 eventos y coinciden con el doble', () => {
    const sql = readFileSync(
      new URL('../../supabase/migrations/0041_induccion_evaluacion_y_peligros_abiertos.sql', import.meta.url),
      'utf8',
    );
    const filas = [...sql.matchAll(/\(p_empresa_id, '([a-z_]+)', true, '([a-z]+)',\s*'([^']+)',\s*'([^']+)',\s*'(\{[^']*\})'::jsonb\)/g)];
    expect(filas).toHaveLength(9);
    expect(filas.map((f) => f[1])).toEqual([...EVENTOS_NOTIFICACION]);
    for (const [, evento, prioridad, titulo, mensaje, parametros] of filas) {
      const regla = ActualizacionReglaSchema.parse({
        evento,
        activa: true,
        prioridad,
        tituloPlantilla: titulo,
        mensajePlantilla: mensaje,
        parametros: JSON.parse(parametros ?? '{}'),
        destinatarios: 'todos_sst',
        adminsDestino: [],
      });
      expect(REGLAS_POR_DEFECTO.find((r) => r.evento === evento)).toMatchObject({
        prioridad: regla.prioridad,
        tituloPlantilla: regla.tituloPlantilla,
        mensajePlantilla: regla.mensajePlantilla,
        parametros: regla.parametros,
      });
    }
  });

  it('destinatarios: todos los sst activos, o los específicos que siguen activos', () => {
    const admins = [
      { id: 'a', nombre: null, email: 'a@x.co', rol: 'sst' },
      { id: 'b', nombre: null, email: 'b@x.co', rol: 'consulta' },
    ] as const;
    expect(destinatariosDe({ destinatarios: 'todos_sst', adminsDestino: [] }, admins)).toEqual(['a']);
    expect(destinatariosDe({ destinatarios: 'especificos', adminsDestino: ['b', 'zz', 'b'] }, admins)).toEqual(['b']);
  });

  it('valores: sede por defecto, días del parámetro y sin punto final doble ("riesgos.." → "riesgos.")', () => {
    const valores = valoresPlantilla({ nombre: 'Ana', sede: '  ' }, { curso: 'Tu trabajo tiene riesgos. ' }, { dias: 5 });
    expect(valores).toEqual({ curso: 'Tu trabajo tiene riesgos', nombre: 'Ana', sede: SEDE_SIN_REGISTRAR, dias: '5' });
    expect(renderizarPlantilla('{nombre} en {curso}.', valores, 300)).toBe('Ana en Tu trabajo tiene riesgos.');
  });
});

// ── Disparadores ────────────────────────────────────────────────────────────────────────────────────────────

describe('notificar en los eventos', () => {
  it('reporte de peligros: un aviso por responsable SST, con nombre, curso, sede y enlace; sin lo que escribió', async () => {
    const { reportarPeligros, notificaciones } = montar();
    await reportarPeligros();

    const avisos = notificaciones.bandeja.filter((n) => n.evento === 'reporte_riesgo_nuevo');
    expect(avisos.map((n) => n.adminId).sort()).toEqual([ADMIN.id, SST_2.id].sort());
    expect(avisos[0]).toMatchObject({
      prioridad: 'alta',
      titulo: `Nuevo reporte de peligros: ${TRABAJADOR.nombre}`,
      enlace: `/admin/trabajadores/${TRABAJADOR.id}`,
      entidadTipo: 'identificacion_peligros',
      empresaId: EMPRESA.id,
    });
    expect(avisos[0]?.mensaje).toContain(CURSO.titulo);
    expect(avisos[0]?.mensaje).toContain(SEDE_SIN_REGISTRAR);
    const texto = JSON.stringify(avisos);
    for (const privado of ['Frente 3', 'formaleta', 'Dolor lumbar', 'Mezcladora', 'Tapones', TRABAJADOR.cedula])
      expect(texto).not.toContain(privado);
    // Ni el admin de consulta (regla "todos los SST") ni el de otra empresa.
    expect(notificaciones.bandeja.some((n) => n.adminId === CONSULTA.id || n.adminId === ADMIN_OTRA_EMPRESA.id)).toBe(false);
  });

  it('si notificar falla, la acción original se completa igual y queda un log sin datos personales', async () => {
    const { reportarPeligros, notificaciones, identificaciones } = montar();
    const consola = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    notificaciones.fallar.activo = true;

    const registro = await reportarPeligros();

    expect(registro.identificacion).toBeTruthy();
    expect(identificaciones).toHaveLength(1);
    expect(notificaciones.bandeja).toHaveLength(0);
    const lineas = consola.mock.calls.map((c) => String(c[0]));
    const linea = lineas.find((l) => l.includes('notificacion_fallida'));
    expect(linea).toContain('reporte_riesgo_nuevo');
    expect(linea).not.toContain(TRABAJADOR.nombre);
  });

  it('regla inactiva: no avisa; destinatarios específicos: solo los elegidos (también uno de consulta)', async () => {
    const { reportarPeligros, notificaciones } = montar();
    const regla = notificaciones.reglas.find((r) => r.empresaId === EMPRESA.id && r.evento === 'reporte_riesgo_nuevo');
    if (!regla) throw new Error('falta la regla');
    Object.assign(regla, { activa: false });
    await reportarPeligros();
    expect(notificaciones.bandeja).toHaveLength(0);

    const otro = montar();
    const regla2 = otro.notificaciones.reglas.find((r) => r.empresaId === EMPRESA.id && r.evento === 'reporte_riesgo_nuevo');
    Object.assign(regla2 ?? {}, { destinatarios: 'especificos', adminsDestino: [CONSULTA.id] });
    await otro.reportarPeligros();
    expect(otro.notificaciones.bandeja.map((n) => n.adminId)).toEqual([CONSULTA.id]);
  });

  it('evaluación: solo el último intento reprobado avisa', async () => {
    const { services, completarVideo, notificaciones } = montar();
    await completarVideo(OTRO_TRABAJADOR.id, CURSO.id);
    for (let i = 0; i < CURSO.maxIntentos; i++) {
      expect(notificaciones.bandeja.filter((n) => n.evento === 'evaluacion_reprobada_max_intentos')).toHaveLength(0);
      const intento = await services.evaluacion.iniciarIntento(SESION_OTRO, CURSO.id);
      await services.evaluacion.enviarRespuestas(SESION_OTRO, intento.intentoId, respuestasPara(intento, 3));
    }
    const avisos = notificaciones.bandeja.filter((n) => n.evento === 'evaluacion_reprobada_max_intentos');
    expect(avisos).toHaveLength(2);
    expect(avisos[0]).toMatchObject({ titulo: `${OTRO_TRABAJADOR.nombre} agotó los intentos de la evaluación`, entidadTipo: 'intento' });
    expect(avisos[0]?.mensaje).toContain(CURSO.titulo);
  });

  it('certificado: avisa al emitirlo y no al devolver el que ya existía', async () => {
    const { services, notificaciones } = montar();
    const emision = {
      trabajadorId: TRABAJADOR.id,
      programa: { id: PROGRAMA.id, nombre: 'Inducción SG-SST', proyecto: 'Proyecto Cobrasco' },
      cursoId: CURSO.id,
      intento: { id: '00000000-0000-4000-8000-000000000001', puntaje: 9, total: 10 },
      requierePeligros: true,
    };
    await services.certificado.emitir(emision);
    await services.certificado.emitir(emision);
    const avisos = notificaciones.bandeja.filter((n) => n.evento === 'certificado_emitido');
    expect(avisos).toHaveLength(2); // uno por responsable SST, una sola vez
    expect(avisos[0]?.mensaje).toContain('Inducción SG-SST · Proyecto Cobrasco');
    expect(avisos[0]?.entidadTipo).toBe('certificado');
  });
});

// ── API ─────────────────────────────────────────────────────────────────────────────────────────────────────

describe('API de notificaciones', () => {
  it('sin sesión de admin → 401', async () => {
    const { request } = montar();
    expect((await request('/api/admin/notificaciones')).status).toBe(401);
    expect((await request('/api/admin/notificaciones/reglas')).status).toBe(401);
  });

  it('cada admin ve, cuenta y marca solo las suyas (otro admin → 404)', async () => {
    const { request, cookieDe, enviar, reportarPeligros, notificaciones } = montar();
    await reportarPeligros();
    const [mia, ajena] = [ADMIN.id, SST_2.id].map((id) => notificaciones.bandeja.find((n) => n.adminId === id));
    if (!mia || !ajena) throw new Error('faltan avisos');
    const cookie = await cookieDe(ADMIN.email);

    const lista = (await (await request('/api/admin/notificaciones', { headers: { cookie } })).json()) as ListaNotificaciones;
    expect(lista.items.map((n) => n.id)).toEqual([mia.id]);
    expect(lista).toMatchObject({ total: 1, noLeidas: 1, pagina: 1 });
    expect(JSON.stringify(lista)).not.toContain('adminId');

    const ajenaRes = await request(`/api/admin/notificaciones/${ajena.id}/leer`, enviar(cookie, 'POST'));
    expect([ajenaRes.status, ((await ajenaRes.json()) as { codigo: string }).codigo]).toEqual([404, 'notificacion_no_encontrada']);
    expect(ajena.leidaEn).toBeNull();

    const leida = await request(`/api/admin/notificaciones/${mia.id}/leer`, enviar(cookie, 'POST'));
    expect(await leida.json()).toEqual({ noLeidas: 0 });
    expect(await (await request('/api/admin/notificaciones/conteo', { headers: { cookie } })).json()).toEqual({ noLeidas: 0 });
    const noLeidas = (await (await request('/api/admin/notificaciones?noLeidas=1', { headers: { cookie } })).json()) as ListaNotificaciones;
    expect(noLeidas.items).toHaveLength(0);

    // "Leer todas" del segundo admin no toca las del primero ni las de otros.
    const cookie2 = await cookieDe(SST_2.email);
    expect(await (await request('/api/admin/notificaciones/leer-todas', enviar(cookie2, 'POST'))).json()).toEqual({ noLeidas: 0 });
    expect(ajena.leidaEn).not.toBeNull();

    const otraEmpresa = await cookieDe(ADMIN_OTRA_EMPRESA.email);
    const vacia = (await (await request('/api/admin/notificaciones', { headers: { cookie: otraEmpresa } })).json()) as ListaNotificaciones;
    expect(vacia).toMatchObject({ items: [], total: 0, noLeidas: 0 });
  });

  it('filtro por prioridad y paginación', async () => {
    const { request, cookieDe, reportarPeligros } = montar();
    await reportarPeligros();
    const cookie = await cookieDe(ADMIN.email);
    const baja = (await (await request('/api/admin/notificaciones?prioridad=baja', { headers: { cookie } })).json()) as ListaNotificaciones;
    expect(baja.total).toBe(0);
    const alta = (await (
      await request('/api/admin/notificaciones?prioridad=alta&porPagina=1', { headers: { cookie } })
    ).json()) as ListaNotificaciones;
    expect(alta).toMatchObject({ total: 1, porPagina: 1 });
  });

  it('tab por categoría: solo sus eventos, contador de no leídas por tab y categoría inválida ignorada', async () => {
    const { request, cookieDe, reportarPeligros } = montar();
    await reportarPeligros();
    const cookie = await cookieDe(ADMIN.email);
    const pedir = async (query: string) =>
      (await (await request(`/api/admin/notificaciones${query}`, { headers: { cookie } })).json()) as ListaNotificaciones;

    const reportes = await pedir('?categoria=reportes');
    expect(reportes.items.map((n) => n.evento)).toEqual(['reporte_riesgo_nuevo']);
    expect(reportes.noLeidasPorCategoria).toEqual({ reportes: 1, capacitacion: 0, certificados: 0, contratistas: 0, otras: 0 });
    expect((await pedir('?categoria=certificados')).total).toBe(0);
    expect((await pedir('?categoria=otras')).total).toBe(0);
    // Un valor desconocido no filtra (como el resto de la query de la bandeja).
    expect((await pedir('?categoria=nada')).total).toBe(1);
  });

  it('consulta no puede ver ni editar las reglas (403) y no cambia nada', async () => {
    const { request, cookieDe, enviar, notificaciones, auditoria } = montar();
    const cookie = await cookieDe(CONSULTA.email);
    const antes = JSON.stringify(notificaciones.reglas);

    const ver = await request('/api/admin/notificaciones/reglas', { headers: { cookie } });
    expect([ver.status, ((await ver.json()) as { codigo: string }).codigo]).toEqual([403, 'solo_responsable_sst']);
    const regla = REGLAS_POR_DEFECTO[0];
    const editar = await request(
      '/api/admin/notificaciones/reglas',
      enviar(cookie, 'PUT', { reglas: [{ ...regla, activa: false, adminsDestino: [] }] }),
    );
    expect(editar.status).toBe(403);
    expect(JSON.stringify(notificaciones.reglas)).toBe(antes);
    expect(auditoria.filter((a) => a.accion === 'notificacion_regla_actualizada')).toHaveLength(0);
  });

  it('sst edita una regla: 200, queda en audit_log con antes y después; variable inválida → 400', async () => {
    const { request, cookieDe, enviar, auditoria } = montar();
    const cookie = await cookieDe(ADMIN.email);
    const vista = (await (await request('/api/admin/notificaciones/reglas', { headers: { cookie } })).json()) as ReglasNotificacion;
    expect(vista.reglas.map((r) => r.evento)).toEqual([...EVENTOS_NOTIFICACION]);
    expect(vista.admins.map((a) => a.email)).toContain(CONSULTA.email);
    expect(vista.admins.map((a) => a.email)).not.toContain(ADMIN_OTRA_EMPRESA.email);

    const cambio = {
      evento: 'formato_firmado',
      activa: false,
      prioridad: 'alta',
      tituloPlantilla: '{formato} firmado por {nombre}',
      mensajePlantilla: '{nombre} ({sede}) firmó {formato}.',
      parametros: {},
      destinatarios: 'especificos',
      adminsDestino: [SST_2.id],
    };
    const res = await request('/api/admin/notificaciones/reglas', enviar(cookie, 'PUT', { reglas: [cambio] }));
    expect(res.status).toBe(200);
    const guardada = ((await res.json()) as ReglasNotificacion).reglas.find((r) => r.evento === 'formato_firmado');
    expect(guardada).toMatchObject({ activa: false, prioridad: 'alta', destinatarios: 'especificos', adminsDestino: [SST_2.id] });

    const [registro] = auditoria.filter((a) => a.accion === 'notificacion_regla_actualizada');
    expect(registro).toMatchObject({ adminId: ADMIN.id, entidad: 'notificacion_regla', entidadId: guardada?.id });
    expect(JSON.parse(String(registro?.detalle['antes']))).toMatchObject({ activa: true, tituloPlantilla: 'Formato firmado: {formato}' });
    expect(JSON.parse(String(registro?.detalle['despues']))).toMatchObject({
      activa: false,
      tituloPlantilla: '{formato} firmado por {nombre}',
    });

    const invalida = await request(
      '/api/admin/notificaciones/reglas',
      enviar(cookie, 'PUT', { reglas: [{ ...cambio, mensajePlantilla: 'Respuestas: {respuestas}' }] }),
    );
    expect(invalida.status).toBe(400);
    const deOtraEmpresa = await request(
      '/api/admin/notificaciones/reglas',
      enviar(cookie, 'PUT', { reglas: [{ ...cambio, adminsDestino: [ADMIN_OTRA_EMPRESA.id] }] }),
    );
    expect([deOtraEmpresa.status, ((await deOtraEmpresa.json()) as { codigo: string }).codigo]).toEqual([400, 'destinatario_invalido']);
    expect(auditoria.filter((a) => a.accion === 'notificacion_regla_actualizada')).toHaveLength(1);
  });
});
