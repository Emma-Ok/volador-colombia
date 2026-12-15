import { AsistenciaModulo, AsistenciasPersona, FormularioAsistencia, PreregistroPersona } from '@volador/shared';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { createServices } from '../src/aplicacion/index.ts';
import type { ProgramaEmpresa } from '../src/puertos/programa.ts';
import {
  ADMIN,
  CEDULA,
  CODIGO,
  CODIGO_OTP_VALIDO,
  CONFIG_PRUEBAS,
  CONTRATISTA,
  CURSO_POLITICAS,
  EMPRESA,
  FECHA,
  MOD,
  PROGRAMA_MODULOS,
  TRABAJADOR,
  TRABAJADOR_OTRA_EMPRESA,
  crearRepositoriosEnMemoria,
  relojEn,
  uuid,
} from './fakes.ts';

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };
const CONSULTA = { id: '66666666-6666-4666-8666-000000000003', empresaId: EMPRESA.id, email: 'consulta@volador.test', nombre: 'Consulta' };

const ENTRADA = {
  titulo: 'Políticas de {proyecto}',
  campos: [
    { id: 'nombre', etiqueta: 'Nombre', tipo: 'precargado', campo: 'nombre' },
    { id: 'empresa', etiqueta: 'Empresa', tipo: 'precargado', campo: 'empresa' },
    { id: 'correo', etiqueta: 'Correo', tipo: 'precargado', campo: 'correo' },
    { id: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', valorPorDefecto: 'hoy' },
    {
      id: 'p1',
      etiqueta: '¿Qué haces en {proyecto}?',
      tipo: 'opcion_unica',
      opciones: ['Avisar', 'Seguir'],
      correcta: 'Avisar',
      puntos: 1,
    },
    { id: 'claro', etiqueta: '¿Quedó claro?', tipo: 'si_no', opciones: ['Sí', 'No'], alertaSi: ['No'] },
    { id: 'epp', etiqueta: 'EPP', tipo: 'casillas', opciones: ['Casco', 'Botas'], todasObligatorias: true },
    { id: 'acepto', etiqueta: 'Declaración', tipo: 'aceptacion', texto: 'Participé.' },
  ],
  calificacion: { notaMinima: 80, bloqueante: true },
};
const FORMULARIO = FormularioAsistencia.parse(ENTRADA);
const BIEN = { fecha: '2026-12-15', p1: 'Avisar', claro: 'Sí', epp: ['Casco', 'Botas'], acepto: true };
const DATOS = { empresa: { otro: 'Acme SAS' }, correo: 'ana@acme.co' };
const RUTA = `/api/sst/modulos/${MOD.politicas}/asistencia`;

/** El programa de módulos con el formulario en "Socialización de políticas" (video → asistencia). */
function conFormulario(formulario: FormularioAsistencia = FORMULARIO): ProgramaEmpresa {
  return {
    ...PROGRAMA_MODULOS,
    formularios: { [MOD.politicas]: formulario },
    secciones: PROGRAMA_MODULOS.secciones.map((s) => ({
      ...s,
      actividades: s.actividades.map((a) =>
        a.id === MOD.politicas && a.tipo === 'modulo' ? { ...a, config: { ...a.config, formularioAsistencia: true } } : a,
      ),
    })),
  };
}

async function montar(programa: ProgramaEmpresa = conFormulario()) {
  const reloj = relojEn('2026-12-15T15:00:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora, undefined, undefined, programa);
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
  const login = { codigoEmpresa: CODIGO, cedula: CEDULA, fechaExpedicion: FECHA };
  const persona = cookieDe(await pedir('POST', '/api/sst/login', '', login));
  const enviar = (respuestas: object = BIEN, preregistro: object | null = DATOS) =>
    pedir('POST', RUTA, persona, { respuestas, ...(preregistro ? { preregistro } : {}) });
  const modulo = async () => {
    const r = (await (await pedir('GET', '/api/sst/programa', persona)).json()) as {
      estados: { actividadId: string; estado: string; pasos: { paso: string; estado: string }[] }[];
    };
    const e = r.estados.find((x) => x.actividadId === MOD.politicas);
    return { estado: e?.estado, pasos: e?.pasos.map((p) => [p.paso, p.estado]) };
  };
  return {
    ...memoria,
    reloj,
    pedir,
    persona,
    enviar,
    modulo,
    verVideo: () => memoria.completarVideo(TRABAJADOR.id, CURSO_POLITICAS.id),
    sst: await ingresarAdmin(ADMIN.email),
    consulta: await ingresarAdmin(CONSULTA.email),
    preregistros: () => [...memoria.asistencias.preregistros.values()],
    acciones: (accion: string) => memoria.auditoria.filter((a) => a.accion === accion),
  };
}

const codigoDe = async (res: Response) => [res.status, ((await res.json()) as { codigo: string }).codigo];

describe('GET /api/sst/modulos/:id/asistencia', () => {
  it('trae el formulario con el proyecto, los datos de la persona y lo que le falta, sin las claves', async () => {
    const m = await montar();
    const res = await m.pedir('GET', RUTA, m.persona);
    expect(res.status).toBe(200);
    const texto = await res.text();
    expect(texto).not.toMatch(/correcta|puntos|alertaSi|bloqueaSi|\{proyecto\}/);
    const cuerpo = AsistenciaModulo.parse(JSON.parse(texto));
    expect(cuerpo.formulario.titulo).toBe('Políticas de Cobrasco');
    expect(cuerpo.precargados).toMatchObject({ nombre: TRABAJADOR.nombre, documento: TRABAJADOR.cedula, empresa: null });
    expect(cuerpo.faltantes).toEqual(['empresa', 'correo']);
    expect(cuerpo.empresas.map((e) => e.nombre)).toEqual(['Volador Colombia S.A.S.', 'Kluane', 'Visitante']);
    expect(cuerpo.yaRespondida).toBe(false);
  });

  it('404 en un módulo sin formulario o ajeno; 401 sin sesión; 403 en la otra audiencia', async () => {
    const m = await montar();
    const sinFormulario = await m.pedir('GET', `/api/sst/modulos/${MOD.induccion}/asistencia`, m.persona);
    expect(await codigoDe(sinFormulario)).toEqual([404, 'asistencia_sin_formulario']);
    expect((await m.pedir('GET', `/api/sst/modulos/${uuid(424242)}/asistencia`, m.persona)).status).toBe(404);
    expect((await m.pedir('GET', RUTA)).status).toBe(401);
    expect((await m.pedir('GET', `/api/contratistas/modulos/${MOD.politicas}/asistencia`, m.persona)).status).toBe(403);
  });

  it('el programa avisa que hay formulario, pero no lo envía', async () => {
    const m = await montar();
    const texto = await (await m.pedir('GET', '/api/sst/programa', m.persona)).text();
    expect(texto).toContain('"formularioAsistencia":true');
    expect(texto).not.toMatch(/correcta|Avisar/);
  });
});

describe('POST /api/sst/modulos/:id/asistencia', () => {
  it('los datos salen de la base aunque el cliente mande otros, y quedan copiados', async () => {
    const m = await montar();
    await m.verVideo();
    const res = await m.enviar({ ...BIEN, nombre: 'Otra Persona', empresa: 'Falsa' }, { ...DATOS, cargo: 'Gerente' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ puntaje: 100, aprobado: true, alertas: [], bloqueada: false, registrada: true });
    const [guardada] = m.asistencias.guardadas;
    expect(guardada?.datosPrecargados).toEqual({
      nombre: TRABAJADOR.nombre,
      documento: TRABAJADOR.cedula,
      empresa: 'Acme SAS',
      cargo: TRABAJADOR.cargo,
      correo: 'ana@acme.co',
      modalidad: null,
    });
    expect(guardada?.respuestas).toEqual(BIEN);
    expect(guardada?.calificacion).toEqual({ puntaje: 100, aprobado: true, notaMinima: 80, bloqueante: true });
    expect(m.trabajadores.find((t) => t.id === TRABAJADOR.id)?.cargo).toBe(TRABAJADOR.cargo);
    expect(await m.modulo()).toEqual({
      estado: 'completada',
      pasos: [
        ['video', 'completada'],
        ['asistencia', 'completada'],
      ],
    });
  });

  it('lo que falta del pre-registro se pide una vez y queda auditado a nombre de la persona', async () => {
    const m = await montar();
    await m.verVideo();
    expect(await codigoDe(await m.enviar(BIEN, null))).toEqual([400, 'preregistro_incompleto']);
    expect(await codigoDe(await m.enviar(BIEN, { ...DATOS, empresa: { empresaOrigenId: uuid(1) } }))).toEqual([
      400,
      'empresa_no_disponible',
    ]);
    expect((await m.enviar(BIEN, { ...DATOS, correo: 'no-es-correo' })).status).toBe(400);
    expect(m.preregistros()).toEqual([]);
    const kluane = m.asistencias.empresas[1]?.id ?? '';
    expect((await m.enviar(BIEN, { ...DATOS, empresa: { empresaOrigenId: kluane } })).status).toBe(201);
    expect(m.preregistros()).toEqual([{ empresaOrigenId: kluane, correo: 'ana@acme.co' }]);
    const [fila] = m.acciones('completar_preregistro');
    expect(fila).toMatchObject({ adminId: null, trabajadorId: TRABAJADOR.id, entidadId: TRABAJADOR.id });
    expect(fila?.detalle['antes']).toBe('{"empresa":null,"correo":null}');
    const despues = AsistenciaModulo.parse(await (await m.pedir('GET', RUTA, m.persona)).json());
    expect(despues).toMatchObject({ faltantes: [], empresas: [], yaRespondida: true, precargados: { empresa: 'Kluane' } });
  });

  it('obligatorios, casillas incompletas, opción inválida y sin aceptar → 400 sin guardar nada', async () => {
    const m = await montar();
    await m.verVideo();
    const malas = [
      {},
      { ...BIEN, epp: ['Casco'] },
      { ...BIEN, p1: 'Inventada' },
      { ...BIEN, acepto: false },
      { ...BIEN, fecha: '2026-02-30' },
    ];
    for (const respuestas of malas) expect(await codigoDe(await m.enviar(respuestas))).toEqual([400, 'respuestas_invalidas']);
    expect((await m.pedir('POST', RUTA, m.persona, { respuestas: { p1: 3 } })).status).toBe(400);
    expect(m.asistencias.guardadas).toEqual([]);
    expect(m.preregistros()).toEqual([]);
    expect(m.acciones('completar_preregistro')).toEqual([]);
  });

  it('sin ver el video → 409', async () => {
    const m = await montar();
    expect(await codigoDe(await m.enviar())).toEqual([409, 'video_pendiente']);
  });

  it('bloqueante sin aprobar: guarda el intento, no completa el módulo y permite el intento 2', async () => {
    const m = await montar();
    await m.verVideo();
    const primero = await m.enviar({ ...BIEN, p1: 'Seguir', claro: 'No' });
    expect(primero.status).toBe(201);
    const texto = await primero.text();
    expect(texto).not.toContain('correcta');
    expect(JSON.parse(texto)).toEqual({
      puntaje: 0,
      aprobado: false,
      alertas: ['Por reforzar: ¿Qué haces en Cobrasco?', '¿Quedó claro?: No'],
      bloqueada: false,
      registrada: false,
    });
    expect((await m.modulo()).estado).toBe('en_progreso');
    expect((await m.enviar({ ...BIEN, p1: 'Seguir' }, null)).status).toBe(201);
    expect((await m.enviar(BIEN, null)).status).toBe(201);
    expect(m.asistencias.guardadas.map((g) => [g.intento, g.valida, g.alertas.length])).toEqual([
      [1, false, 2],
      [2, false, 1],
      [3, true, 0],
    ]);
    expect((await m.modulo()).estado).toBe('completada');
    expect(await codigoDe(await m.enviar(BIEN, null))).toEqual([409, 'asistencia_registrada']);

    // Una sola notificación por persona y módulo, solo a SST y sin las respuestas.
    const avisos = m.notificaciones.bandeja.filter((n) => n.evento === 'asistencia_refuerzo');
    expect(avisos.map((n) => n.adminId)).toEqual([ADMIN.id]);
    expect(avisos[0]?.mensaje).toContain(TRABAJADOR.nombre);
    expect(JSON.stringify(avisos)).not.toMatch(/Seguir|claro|Cobrasco\?/);
  });

  it('calificación no bloqueante: sin aprobar también completa el módulo', async () => {
    const m = await montar(conFormulario({ ...FORMULARIO, calificacion: { notaMinima: 80, bloqueante: false } }));
    await m.verVideo();
    expect(await (await m.enviar({ ...BIEN, p1: 'Seguir' })).json()).toMatchObject({ aprobado: false, registrada: true });
    expect((await m.modulo()).estado).toBe('completada');
  });

  it('las respuestas no se pueden modificar ni borrar (no hay ruta)', async () => {
    const m = await montar();
    for (const metodo of ['PUT', 'PATCH', 'DELETE']) expect((await m.pedir(metodo, RUTA, m.persona, {})).status).toBe(404);
    expect(Object.keys(m.repos.asistencias).filter((k) => /eliminar|borrar|actualizar|editar/.test(k))).toEqual([]);
  });
});

describe('versiones', () => {
  it('sin formulario, la asistencia sigue registrándose sola', async () => {
    const m = await montar(PROGRAMA_MODULOS);
    await m.verVideo();
    expect(await m.modulo()).toEqual({
      estado: 'completada',
      pasos: [
        ['video', 'completada'],
        ['asistencia', 'completada'],
      ],
    });
  });

  it('publicar el formulario después no se lo pide a quien ya completó; a quien entra de nuevo, sí', async () => {
    const m = await montar(PROGRAMA_MODULOS);
    await m.verVideo();
    expect((await m.modulo()).estado).toBe('completada');

    const PR = '/api/admin/contenido/programas/trabajador/borrador';
    expect((await m.pedir('POST', PR, m.sst, {})).status).toBe(200);
    const modulo = () =>
      m.programas
        .find((p) => p.estado === 'borrador')
        ?.secciones.flatMap((s) => s.actividades)
        .find((a) => 'cursoId' in a && a.cursoId === CURSO_POLITICAS.id);
    const ruta = `${PR}/actividades/${modulo()?.id ?? ''}/formulario-asistencia`;

    const invalido = await m.pedir('PUT', ruta, m.sst, { formulario: { ...ENTRADA, campos: [...ENTRADA.campos, ENTRADA.campos[0]] } });
    expect(await invalido.json()).toMatchObject({ codigo: 'formulario_invalido', mensaje: 'campo 9, id: el id «nombre» está repetido' });
    const guardado = await m.pedir('PUT', ruta, m.sst, { formulario: ENTRADA });
    expect(guardado.status).toBe(200);
    expect(await guardado.json()).toMatchObject({
      borrador: { formulariosAsistencia: { [modulo()?.id ?? '']: { titulo: ENTRADA.titulo } } },
    });
    expect(m.acciones('contenido_formulario_asistencia')[0]?.detalle).toMatchObject({ antes: 'null' });
    const resumen = (await (await m.pedir('GET', `${PR}/resumen`, m.sst)).json()) as { modificadas: string[] };
    expect(resumen.modificadas).toEqual(['Socialización de políticas: formulario de asistencia']);
    const publicado = m.programas.find((p) => p.estado === 'borrador');
    expect((await m.pedir('POST', `${PR}/publicar`, m.sst, {})).status).toBe(200);

    expect((await m.modulo()).estado).toBe('completada');
    expect(await codigoDe(await m.pedir('GET', RUTA, m.persona))).toEqual([404, 'asistencia_sin_formulario']);
    // Reinducción: nuevo ciclo, inscrita en la versión publicada.
    m.inscripciones.clear();
    expect(publicado && m.programas.find((p) => p.id === publicado.id)?.estado).toBe('publicado');
    const nueva = `/api/sst/modulos/${publicado?.secciones.flatMap((s) => s.actividades).at(-1)?.id ?? ''}/asistencia`;
    expect((await m.pedir('GET', nueva, m.persona)).status).toBe(200);
  });
});

describe('panel', () => {
  async function conRespuesta() {
    const m = await montar();
    await m.verVideo();
    await m.enviar({ ...BIEN, claro: 'No' });
    return m;
  }
  const VER = `/api/admin/personas/${TRABAJADOR.id}/asistencias`;
  const CSV = `/api/admin/modulos/${CURSO_POLITICAS.id}/asistencias.csv`;
  const HOY = '?desde=2026-12-15&hasta=2026-12-15';

  it('consulta → 403 al ver, exportar, empresas y configuración, sin auditar ni cambiar nada', async () => {
    const m = await conRespuesta();
    const previas = m.auditoria.length;
    const empresa = `/api/admin/empresas-origen/${m.asistencias.empresas[0]?.id ?? ''}`;
    const intentos: [string, string, unknown?][] = [
      ['GET', VER],
      ['GET', `${CSV}${HOY}`],
      ['GET', '/api/admin/empresas-origen'],
      ['POST', '/api/admin/empresas-origen', { nombre: 'Nueva' }],
      ['PATCH', empresa, { activo: false }],
      ['PUT', '/api/admin/empresa', { proyectoNombre: 'Otro' }],
    ];
    for (const [metodo, ruta, cuerpo] of intentos) {
      expect(await codigoDe(await m.pedir(metodo, ruta, m.consulta, cuerpo)), ruta).toEqual([403, 'solo_responsable_sst']);
    }
    expect(m.auditoria).toHaveLength(previas);
    expect(m.marca.empresa.proyectoNombre).toBe('Cobrasco');
  });

  it('sst ve las asistencias de la persona y queda auditado sin los datos', async () => {
    const m = await conRespuesta();
    const res = await m.pedir('GET', VER, m.sst);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const { asistencias } = AsistenciasPersona.parse(await res.json());
    expect(asistencias).toHaveLength(1);
    expect(asistencias[0]).toMatchObject({ moduloTitulo: CURSO_POLITICAS.titulo, alertas: ['¿Quedó claro?: No'], valida: true });
    expect(asistencias[0]?.respuestas).toContainEqual({ campoId: 'p1', etiqueta: '¿Qué haces en Cobrasco?', valor: 'Avisar' });
    expect(m.acciones('ver_asistencias').map((a) => [a.adminId, a.entidadId, a.detalle])).toEqual([
      [ADMIN.id, TRABAJADOR.id, { antes: null, despues: '{"registros":1}' }],
    ]);
    expect((await m.pedir('GET', '/api/admin/personas/no-es-uuid/asistencias', m.sst)).status).toBe(400);
    expect((await m.pedir('GET', `/api/admin/personas/${TRABAJADOR_OTRA_EMPRESA.id}/asistencias`, m.sst)).status).toBe(404);
  });

  describe('corregir el pre-registro', () => {
    const DATOS_PERSONA = `/api/admin/personas/${TRABAJADOR.id}/preregistro`;

    it('sst corrige correo, cargo y empresa, queda auditado y la asistencia anterior no cambia', async () => {
      const m = await conRespuesta();
      const copia = structuredClone(m.asistencias.guardadas[0]);
      expect(PreregistroPersona.parse(await (await m.pedir('GET', DATOS_PERSONA, m.sst)).json())).toMatchObject({
        cargo: TRABAJADOR.cargo,
        correo: 'ana@acme.co',
        empresaOrigenId: null,
        empresaOrigenOtro: 'Acme SAS',
        empresaContratista: null,
      });
      const kluane = m.asistencias.empresas[1]?.id ?? '';
      const cambios = { correo: 'Ana.Nueva@acme.co', cargo: 'Geóloga', empresa: { empresaOrigenId: kluane } };
      const res = await m.pedir('PATCH', DATOS_PERSONA, m.sst, cambios);
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({
        correo: 'ana.nueva@acme.co',
        cargo: 'Geóloga',
        empresaOrigenId: kluane,
        empresaOrigenOtro: null,
      });
      const [fila] = m.acciones('editar_datos_preregistro');
      expect(fila).toMatchObject({ adminId: ADMIN.id, entidad: 'trabajadores', entidadId: TRABAJADOR.id });
      expect([fila?.detalle['antes'], fila?.detalle['despues']]).toEqual([
        JSON.stringify({ empresa: 'Acme SAS', cargo: TRABAJADOR.cargo, correo: 'ana@acme.co' }),
        JSON.stringify({ empresa: 'Kluane', cargo: 'Geóloga', correo: 'ana.nueva@acme.co' }),
      ]);
      expect(m.asistencias.guardadas).toEqual([copia]);
      // El portal ya muestra lo corregido.
      expect(await (await m.pedir('GET', RUTA, m.persona)).json()).toMatchObject({ precargados: { empresa: 'Kluane', cargo: 'Geóloga' } });

      // «Otro» reemplaza la del catálogo; guardar lo mismo no escribe ni audita.
      const otra = { empresa: { otro: 'Temporal X' } };
      expect(await (await m.pedir('PATCH', DATOS_PERSONA, m.sst, otra)).json()).toMatchObject({
        empresaOrigenId: null,
        empresaOrigenOtro: 'Temporal X',
      });
      expect((await m.pedir('PATCH', DATOS_PERSONA, m.sst, otra)).status).toBe(200);
      expect(m.acciones('editar_datos_preregistro')).toHaveLength(2);
    });

    it('consulta → 403 al ver y al corregir, sin cambios; datos inválidos → 400; persona ajena → 404', async () => {
      const m = await conRespuesta();
      const antes = m.preregistros();
      for (const [metodo, cuerpo] of [['GET'], ['PATCH', { correo: 'x@y.co' }]] as const) {
        expect(await codigoDe(await m.pedir(metodo, DATOS_PERSONA, m.consulta, cuerpo))).toEqual([403, 'solo_responsable_sst']);
      }
      for (const cuerpo of [{}, { correo: 'no-es-correo' }, { nombre: 'Otro' }, { empresa: { empresaOrigenId: uuid(1) } }]) {
        expect((await m.pedir('PATCH', DATOS_PERSONA, m.sst, cuerpo)).status).toBe(400);
      }
      const ajena = `/api/admin/personas/${TRABAJADOR_OTRA_EMPRESA.id}/preregistro`;
      expect((await m.pedir('PATCH', ajena, m.sst, { correo: 'x@y.co' })).status).toBe(404);
      expect(m.preregistros()).toEqual(antes);
      expect(m.acciones('editar_datos_preregistro')).toEqual([]);
    });

    it('la empresa de un contratista es la contratista: 409; el correo sí se corrige', async () => {
      const m = await montar();
      const empresa = await m.repos.empresasContratistas.asegurar(EMPRESA.id, [{ nombre: 'Perforaciones SAS', nit: '900111222' }]);
      m.empresaContratistaDe.set(CONTRATISTA.id, empresa.get('900111222') ?? '');
      const ruta = `/api/admin/personas/${CONTRATISTA.id}/preregistro`;
      const ficha = PreregistroPersona.parse(await (await m.pedir('GET', ruta, m.sst)).json());
      expect(ficha.empresaContratista).toBe('Perforaciones SAS');
      expect(await codigoDe(await m.pedir('PATCH', ruta, m.sst, { empresa: { otro: 'Otra SAS' } }))).toEqual([409, 'empresa_contratista']);
      expect(await (await m.pedir('PATCH', ruta, m.sst, { correo: 'c@obra.co' })).json()).toMatchObject({ correo: 'c@obra.co' });
    });
  });

  it('CSV del módulo con BOM, una fila por respuesta y los campos del formulario', async () => {
    const m = await conRespuesta();
    const res = await m.pedir('GET', `${CSV}${HOY}`, m.sst);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toContain('asistencia-2026-12-15-a-2026-12-15.csv');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const [encabezado, fila, resto] = new TextDecoder().decode(bytes).split('\r\n');
    expect(encabezado).toBe(
      'Fecha;Nombre;Documento;Empresa;Cargo;Correo;Modalidad;Cuenta como asistencia;Puntaje;Aprobado;Alertas;Fecha;¿Qué haces en Cobrasco?;¿Quedó claro?;EPP;Declaración',
    );
    expect(fila).toBe(
      `2026-12-15 10:00;${TRABAJADOR.nombre};${TRABAJADOR.cedula};Acme SAS;${TRABAJADOR.cargo ?? ''};ana@acme.co;;Sí;100;Sí;¿Quedó claro?: No;2026-12-15;Avisar;No;Casco, Botas;Sí`,
    );
    expect(resto).toBe('');
    expect(m.acciones('exportar_asistencia')[0]?.detalle['despues']).toBe(
      JSON.stringify({ registros: 1, modulo: CURSO_POLITICAS.titulo, desde: '2026-12-15', hasta: '2026-12-15' }),
    );
  });

  it('el CSV excluye las cuentas de prueba y lo que está fuera del rango; rango inválido → 400', async () => {
    const m = await conRespuesta();
    const filas = async (rango: string) => (await (await m.pedir('GET', `${CSV}${rango}`, m.sst)).text()).trim().split('\r\n').length - 1;
    expect(await filas('?desde=2026-12-14&hasta=2026-12-14')).toBe(0);
    expect(await filas(HOY)).toBe(1);
    await m.repos.situaciones.marcarPrueba(TRABAJADOR.id, EMPRESA.id, true);
    expect(await filas(HOY)).toBe(0);
    expect((await m.pedir('GET', `${CSV}?desde=2026-12-15&hasta=2026-12-01`, m.sst)).status).toBe(400);
    expect((await m.pedir('GET', CSV, m.sst)).status).toBe(400);
    expect((await m.pedir('GET', `/api/admin/modulos/${uuid(1)}/asistencias.csv${HOY}`, m.sst)).status).toBe(404);
  });

  it('empresas de origen: agregar, renombrar, mover y desactivar, con antes y después', async () => {
    const m = await montar();
    type Lista = { empresas: { id: string; nombre: string; orden: number; activo: boolean }[] };
    const base = '/api/admin/empresas-origen';
    const creada = await m.pedir('POST', base, m.sst, { nombre: 'Proyectamos' });
    expect(creada.status).toBe(201);
    const nueva = ((await creada.json()) as Lista).empresas.at(-1);
    expect(nueva).toMatchObject({ nombre: 'Proyectamos', orden: 4, activo: true });
    expect(await codigoDe(await m.pedir('POST', base, m.sst, { nombre: 'kluane' }))).toEqual([409, 'empresa_origen_duplicada']);
    expect(await codigoDe(await m.pedir('PATCH', `${base}/${uuid(1)}`, m.sst, { activo: false }))).toEqual([
      404,
      'empresa_origen_no_encontrada',
    ]);
    expect((await m.pedir('PATCH', `${base}/${nueva?.id ?? ''}`, m.sst, {})).status).toBe(400);

    const movida = (await (await m.pedir('PATCH', `${base}/${nueva?.id ?? ''}`, m.sst, { orden: 1, activo: false })).json()) as Lista;
    expect(movida.empresas.map((e) => [e.nombre, e.orden])).toEqual([
      ['Proyectamos', 1],
      ['Volador Colombia S.A.S.', 2],
      ['Kluane', 3],
      ['Visitante', 4],
    ]);
    const { detalle } = m.acciones('empresa_origen_actualizada')[0] ?? {};
    expect([detalle?.['antes'], detalle?.['despues']]).toEqual([
      expect.stringContaining('"activo":true'),
      expect.stringContaining('"activo":false'),
    ]);
    // La desactivada ya no se ofrece en el portal.
    const portal = AsistenciaModulo.parse(await (await m.pedir('GET', RUTA, m.persona)).json());
    expect(portal.empresas.map((e) => e.nombre)).not.toContain('Proyectamos');
  });

  it('el nombre del proyecto se guarda con antes y después, y vacío → 400', async () => {
    const m = await montar();
    expect((await m.pedir('PUT', '/api/admin/empresa', m.sst, { proyectoNombre: '  ' })).status).toBe(400);
    const res = await m.pedir('PUT', '/api/admin/empresa', m.sst, { proyectoNombre: 'Mina Norte' });
    expect(await res.json()).toMatchObject({ proyectoNombre: 'Mina Norte' });
    expect(m.acciones('empresa_marca_actualizada')[0]?.detalle).toMatchObject({
      antes: expect.stringContaining('Cobrasco') as string,
      despues: expect.stringContaining('Mina Norte') as string,
    });
    expect(await (await m.pedir('GET', RUTA, m.persona)).text()).toContain('Políticas de Mina Norte');
  });
});
