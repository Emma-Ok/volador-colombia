import {
  EnviarFormatoPayloadSchema,
  EsquemaFormatoSchema,
  NO_RESPONDE,
  validarDatosFormato,
  type EsquemaFormato,
  type SesionTrabajador,
} from '@volador/shared';
import { createHash } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { AppError } from '../src/dominio/errores.ts';
import type { AdminSesionActiva } from '../src/puertos/admin.ts';
import type { FormatoDefinicion } from '../src/puertos/formatos.ts';
import type { ProgramaEmpresa } from '../src/puertos/programa.ts';
import { PERFIL_LABORAL_VACIO } from '../src/puertos/formatos.ts';
import { enmascararIp, leyendaFirmaEscrita } from '../src/aplicacion/formatoPdf.ts';
import { huellaEnvio } from '../src/aplicacion/formatos.ts';
import { calcularPrellenado, decodificarFirma } from '../src/dominio/formatos.ts';
import { createServices } from '../src/aplicacion/index.ts';
import {
  ACT,
  ADMIN,
  ADMIN_OTRA_EMPRESA,
  CODIGO,
  CONFIG_PRUEBAS,
  CURSO,
  CURSO_POLITICAS,
  CONTRATISTA,
  EMPRESA,
  OTRA_EMPRESA,
  OTRO_TRABAJADOR,
  PREGUNTAS,
  PROGRAMA,
  TRABAJADOR,
  TRABAJADOR_OTRA_EMPRESA,
  crearRepositoriosEnMemoria,
  relojEn,
  esErr,
  valor,
  desenvolver,
} from './fakes.ts';

// ── Datos de prueba ──────────────────────────────────────────────────────────────────────────────────────────

const T = '2026-12-06T21:30:00.000Z'; // 16:30 en Colombia
const F_SALUD = 'f0000000-0000-4000-8000-000000000057';
const F_DATOS = 'f0000000-0000-4000-8000-000000000011';

const ESQUEMA_SALUD: EsquemaFormato = {
  secciones: [
    {
      id: 'aviso',
      titulo: 'Tratamiento de datos',
      campos: [{ id: 'texto', etiqueta: 'Aviso', tipo: 'texto_legal', obligatorio: false, texto: '## 1. TÍTULO\nPárrafo.\n- Viñeta' }],
    },
    {
      id: 'datos',
      titulo: 'Datos generales',
      campos: [
        { id: 'nombre', etiqueta: 'Nombre', tipo: 'texto', obligatorio: true, prellenarDesde: 'nombre' },
        { id: 'cedula', etiqueta: 'Cédula', tipo: 'texto', obligatorio: true, prellenarDesde: 'cedula' },
        { id: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', obligatorio: true, prellenarDesde: 'fecha_hoy' },
        { id: 'edad', etiqueta: 'Edad', tipo: 'numero', obligatorio: true, min: 14, max: 100 },
        { id: 'poliza', etiqueta: 'Póliza', tipo: 'texto', obligatorio: false },
        {
          id: 'modalidad',
          etiqueta: 'Modalidad',
          tipo: 'seleccion',
          obligatorio: true,
          prellenarDesde: 'modalidad_vinculacion',
          opciones: [
            { valor: 'directo', etiqueta: 'Directo' },
            { valor: 'contratista', etiqueta: 'Contratista' },
          ],
        },
      ],
    },
    {
      id: 'salud',
      titulo: 'Antecedentes',
      campos: [
        { id: 'diabetes', etiqueta: '¿Diabetes?', tipo: 'si_no_cual', obligatorio: true, sensible: true, etiquetaCual: 'Explique' },
        { id: 'fuma', etiqueta: '¿Fuma?', tipo: 'si_no', obligatorio: true, sensible: true },
        { id: 'rh', etiqueta: 'RH', tipo: 'texto', obligatorio: true, sensible: true },
      ],
    },
    {
      id: 'declaracion',
      titulo: 'Declaración',
      campos: [
        {
          id: 'acepto',
          etiqueta: 'Declaración',
          tipo: 'casillas',
          obligatorio: true,
          opciones: [{ valor: 'acepto', etiqueta: 'Declaro que es verdad.' }],
        },
      ],
    },
  ],
  firma: { etiqueta: 'Firma' },
};

const ESQUEMA_DATOS: EsquemaFormato = {
  secciones: [
    {
      id: 'titular',
      titulo: 'Titular',
      campos: [
        { id: 'nombre', etiqueta: 'Nombre', tipo: 'texto', obligatorio: true, prellenarDesde: 'nombre' },
        {
          id: 'en_calidad_de',
          etiqueta: 'En calidad de',
          tipo: 'seleccion',
          obligatorio: true,
          prellenarDesde: 'modalidad_vinculacion',
          opciones: [
            { valor: 'directo', etiqueta: 'Empleado directo' },
            { valor: 'contratista', etiqueta: 'Contratista' },
            { valor: 'otro', etiqueta: 'Otro', pideCual: true },
          ],
        },
        { id: 'ciudad', etiqueta: 'Ciudad', tipo: 'texto', obligatorio: true },
        { id: 'acepto', etiqueta: 'Acepto', tipo: 'casillas', obligatorio: true, opciones: [{ valor: 'acepto', etiqueta: 'Acepto' }] },
      ],
    },
  ],
  firma: { etiqueta: 'Firma del titular' },
};

const definicion = (id: string, codigo: string, esquema: EsquemaFormato, empresaId = EMPRESA.id): FormatoDefinicion => ({
  id,
  empresaId,
  codigo,
  titulo: `Formato ${codigo}`,
  proceso: 'PROCESO DE PRUEBA',
  version: '1',
  fechaVersion: '01-01-2026',
  esquema,
});

/** El programa de pruebas con sus dos formatos convertidos en digitales. */
const PROGRAMA_DIGITAL: ProgramaEmpresa = {
  ...PROGRAMA,
  secciones: PROGRAMA.secciones.map((s) => ({
    ...s,
    actividades: s.actividades.map((a) => (a.tipo === 'formato' ? { ...a, formatoId: a.id === ACT.formato1 ? F_SALUD : F_DATOS } : a)),
  })),
};

/** PNG RGBA real (`ancho` × `alto`, una línea negra) para la firma. */
function png(ancho = 300, alto = 100): Uint8Array {
  const fila = 1 + ancho * 4;
  const crudo = Buffer.alloc(fila * alto);
  for (let x = 10; x < ancho - 10; x++) crudo.writeUInt32BE(0x000000ff, Math.floor(alto / 2) * fila + 1 + x * 4);
  const bloque = (tipo: string, datos: Buffer) => {
    const largo = Buffer.alloc(4);
    largo.writeUInt32BE(datos.length);
    const cuerpo = Buffer.concat([Buffer.from(tipo, 'ascii'), datos]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(cuerpo) >>> 0);
    return Buffer.concat([largo, cuerpo, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(ancho, 0);
  ihdr.writeUInt32BE(alto, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      bloque('IHDR', ihdr),
      bloque('IDAT', deflateSync(crudo)),
      bloque('IEND', Buffer.alloc(0)),
    ]),
  );
}
const FIRMA_IMAGEN = `data:image/png;base64,${Buffer.from(png()).toString('base64')}`;
const FIRMA = { tipo: 'trazo' as const, imagen: FIRMA_IMAGEN };

const DATOS_SALUD = {
  edad: 34,
  modalidad: { valor: 'contratista' },
  diabetes: { valor: 'si', cual: 'Tipo 2 desde 2020, metformina' },
  fuma: NO_RESPONDE,
  rh: 'O+',
  acepto: ['acepto'],
};

const sesionDe = (t: { id: string; empresaId: string; nombre: string }): SesionTrabajador => ({
  trabajadorId: t.id,
  empresaId: t.empresaId,
  nombre: t.nombre,
  audiencia: 'trabajador',
});
const SESION = sesionDe(TRABAJADOR);

const adminDe = (rol: 'sst' | 'consulta', cuenta = ADMIN): AdminSesionActiva => ({
  adminId: cuenta.id,
  email: cuenta.email,
  nombre: cuenta.nombre,
  empresaId: cuenta.empresaId,
  empresaNombre: cuenta.empresaId === EMPRESA.id ? EMPRESA.nombre : OTRA_EMPRESA.nombre,
  codigoEmpresa: cuenta.empresaId === EMPRESA.id ? CODIGO : OTRA_EMPRESA.codigo,
  rol,
});

function montar() {
  const reloj = relojEn(T);
  const memoria = crearRepositoriosEnMemoria(reloj.ahora, [CURSO, CURSO_POLITICAS], PREGUNTAS, PROGRAMA_DIGITAL);
  memoria.formatos.push(definicion(F_SALUD, 'SST-FOR-057', ESQUEMA_SALUD), definicion(F_DATOS, 'TH-FOR-011', ESQUEMA_DATOS));
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  return { reloj, memoria, services };
}

async function codigoDeError(promesa: Promise<unknown>): Promise<string> {
  try {
    const salida = await promesa;
    if (esErr(salida)) throw salida.error;
  } catch (error) {
    if (error instanceof AppError) return `${error.status} ${error.codigo}`;
    throw error;
  }
  throw new Error('se esperaba un error');
}

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const pdfComoTexto = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');

// ── Validación del esquema y de las respuestas (lógica pura) ─────────────────────────────────────────────────

describe('validación de formatos (shared, sin zod)', () => {
  const completos = { nombre: 'Ana', cedula: '1', fecha: '2026-12-06', ...DATOS_SALUD };

  it('acepta un formato completo y normaliza (descarta campos desconocidos)', () => {
    const r = validarDatosFormato(ESQUEMA_SALUD, { ...completos, inventado: 'x', poliza: '  ' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.datos).not.toHaveProperty('inventado');
    expect(r.datos).not.toHaveProperty('poliza'); // opcional vacío
    expect(r.datos['diabetes']).toEqual({ valor: 'si', cual: 'Tipo 2 desde 2020, metformina' });
  });

  it('obligatorios, tipos y rangos', () => {
    const r = validarDatosFormato(ESQUEMA_SALUD, { ...completos, rh: '', edad: 7, fecha: '2026-02-30', acepto: ['otra'] });
    expect(r).toEqual({ ok: false, errores: { rh: 'obligatorio', edad: 'fuera_de_rango', fecha: 'invalido', acepto: 'invalido' } });
    expect(validarDatosFormato(ESQUEMA_SALUD, { ...completos, edad: 30.5 })).toMatchObject({ errores: { edad: 'invalido' } });
    expect(validarDatosFormato(ESQUEMA_SALUD, { ...completos, modalidad: { valor: 'visitante' } })).toMatchObject({
      errores: { modalidad: 'invalido' },
    });
  });

  it('campo condicional: SÍ exige el "¿cuál?"; NO lo descarta', () => {
    expect(validarDatosFormato(ESQUEMA_SALUD, { ...completos, diabetes: { valor: 'si', cual: ' ' } })).toMatchObject({
      errores: { diabetes: 'cual_obligatorio' },
    });
    const r = validarDatosFormato(ESQUEMA_SALUD, { ...completos, diabetes: { valor: 'no', cual: 'texto que sobra' } });
    expect(r.ok && r.datos['diabetes']).toEqual({ valor: 'no' });
  });

  it('"Otro" con pideCual exige el detalle', () => {
    const base = { nombre: 'Ana', ciudad: 'Medellín', acepto: ['acepto'] };
    expect(validarDatosFormato(ESQUEMA_DATOS, { ...base, en_calidad_de: { valor: 'otro' } })).toMatchObject({
      errores: { en_calidad_de: 'cual_obligatorio' },
    });
    const r = validarDatosFormato(ESQUEMA_DATOS, { ...base, en_calidad_de: { valor: 'directo', cual: 'x' } });
    expect(r.ok && r.datos['en_calidad_de']).toEqual({ valor: 'directo' });
  });

  it('"Prefiero no responder" solo vale en campos sensibles', () => {
    expect(validarDatosFormato(ESQUEMA_SALUD, { ...completos, rh: NO_RESPONDE, diabetes: NO_RESPONDE }).ok).toBe(true);
    expect(validarDatosFormato(ESQUEMA_SALUD, { ...completos, edad: NO_RESPONDE })).toMatchObject({ errores: { edad: 'invalido' } });
  });

  it('el esquema rechaza ids repetidos y selecciones sin opciones', () => {
    expect(EsquemaFormatoSchema.safeParse(ESQUEMA_SALUD).success).toBe(true);
    const repetido = { ...ESQUEMA_DATOS, secciones: [...ESQUEMA_DATOS.secciones, ESQUEMA_DATOS.secciones[0]] };
    expect(EsquemaFormatoSchema.safeParse(repetido).success).toBe(false);
    const sinOpciones = {
      ...ESQUEMA_DATOS,
      secciones: [{ id: 's', titulo: 'S', campos: [{ id: 'c', etiqueta: 'C', tipo: 'seleccion', obligatorio: true }] }],
    };
    expect(EsquemaFormatoSchema.safeParse(sinOpciones).success).toBe(false);
  });

  it('prellenado: perfil bloqueado; la modalidad solo si es una opción sin "¿cuál?"', () => {
    const perfil = { ...PERFIL_LABORAL_VACIO, nombre: 'Ana', cedula: '1', empresa: 'V', cargo: null, hoy: '2026-12-06' } as const;
    expect(calcularPrellenado(ESQUEMA_SALUD, perfil)).toEqual({
      valores: { nombre: 'Ana', cedula: '1', fecha: '2026-12-06' },
      bloqueados: ['nombre', 'cedula', 'fecha'],
    });
    expect(calcularPrellenado(ESQUEMA_SALUD, { ...perfil, modalidad: 'contratista' }).bloqueados).toContain('modalidad');
    expect(calcularPrellenado(ESQUEMA_SALUD, { ...perfil, modalidad: 'subcontratista' }).bloqueados).not.toContain('modalidad');
    expect(calcularPrellenado(ESQUEMA_DATOS, { ...perfil, modalidad: 'otro' }).bloqueados).not.toContain('en_calidad_de');
  });

  it('firma: solo PNG real y de tamaño razonable', () => {
    expect(desenvolver(decodificarFirma(FIRMA_IMAGEN)).length).toBeGreaterThan(64);
    const jpeg = `data:image/png;base64,${Buffer.from([0xff, 0xd8, ...new Array(100).fill(0)]).toString('base64')}`;
    expect(decodificarFirma(jpeg)).toMatchObject({ ok: false, error: { codigo: 'firma_invalida' } });
    expect(decodificarFirma(`data:image/png;base64,${Buffer.from(png(10, 10)).toString('base64')}`)).toMatchObject({
      ok: false,
      error: { codigo: 'firma_invalida' },
    });
  });

  it('IP enmascarada en el pie', () => {
    expect(enmascararIp('181.52.10.200')).toBe('181.52.*.*');
    expect(enmascararIp('2800:e2:1:2::5')).toBe('2800:e2::*');
    expect(enmascararIp('desconocida')).toBe('no registrada');
  });
});

// ── Servicio del trabajador ──────────────────────────────────────────────────────────────────────────────────

describe('formatos digitales (trabajador)', () => {
  it('obtener: esquema, prellenado bloqueado y sin respuesta', async () => {
    const { services } = montar();
    const f = await services.formatos.obtener(SESION, ACT.formato1);
    expect(f.formato).toMatchObject({ codigo: 'SST-FOR-057', id: F_SALUD });
    expect(f.prellenado).toEqual({ nombre: TRABAJADOR.nombre, cedula: TRABAJADOR.cedula, fecha: '2026-12-06' });
    expect(f.bloqueados).toEqual(['nombre', 'cedula', 'fecha']);
    expect(f.respuesta).toBeNull();
  });

  it('enviar firmado: aviso formato_firmado a los responsables SST, sin ninguna respuesta ni la firma', async () => {
    const { services, memoria } = montar();
    memoria.perfiles.set(TRABAJADOR.id, { ...(await memoria.repos.formatos.findPerfilLaboral(TRABAJADOR.id)), sede: 'Sede Norte' });
    await valor(services.formatos.enviar(SESION, ACT.formato1, { datos: DATOS_SALUD, firma: FIRMA }, { ip: '1.2.3.4', userAgent: null }));

    const avisos = memoria.notificaciones.bandeja.filter((n) => n.evento === 'formato_firmado');
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({
      adminId: ADMIN.id,
      prioridad: 'media',
      titulo: 'Formato firmado: Formato SST-FOR-057',
      mensaje: `${TRABAJADOR.nombre} (Sede Norte) firmó el formato Formato SST-FOR-057.`,
      enlace: `/admin/trabajadores/${TRABAJADOR.id}`,
      entidadTipo: 'formato_respuesta',
    });
    const texto = JSON.stringify(avisos);
    for (const privado of ['diabetes', 'Tipo 2', 'metformina', 'O+', 'contratista', TRABAJADOR.cedula, 'base64']) {
      expect(texto).not.toContain(privado);
    }
  });

  it('enviar: PDF con hash, firma y PDF en el bucket, actividad completa y modalidad al perfil', async () => {
    const { services, memoria } = montar();
    const r = await valor(
      services.formatos.enviar(
        SESION,
        ACT.formato1,
        // Los campos bloqueados se reescriben desde el perfil aunque el cliente mande otra cosa.
        { datos: { ...DATOS_SALUD, nombre: 'Impostor', cedula: '999', fecha: '2020-01-01' }, firma: FIRMA },
        { ip: '181.52.10.200', userAgent: 'Prueba/1.0' },
      ),
    );
    expect(r).toMatchObject({ enviadoAt: T, certificadoCodigo: null });

    const [guardada] = memoria.formatosRespuestas;
    expect(guardada?.datos).toMatchObject({ nombre: TRABAJADOR.nombre, cedula: TRABAJADOR.cedula, fecha: '2026-12-06', fuma: NO_RESPONDE });
    const pdf = memoria.archivosFormatos.get(guardada?.pdfPath ?? '');
    expect(pdf?.tipo).toBe('application/pdf');
    expect(pdfComoTexto(pdf?.contenido ?? new Uint8Array()).startsWith('%PDF-')).toBe(true);
    // `hash_sha256` es el SHA-256 exacto del PDF guardado.
    expect(r.hash).toBe(sha256(pdf?.contenido ?? new Uint8Array()));
    expect(guardada?.hashSha256).toBe(r.hash);
    expect(memoria.archivosFormatos.get(guardada?.firmaPath ?? '')?.tipo).toBe('image/png');
    expect(guardada?.pdfPath.startsWith(`${EMPRESA.id}/${TRABAJADOR.id}/SST-FOR-057-`)).toBe(true);

    expect(memoria.perfiles.get(TRABAJADOR.id)?.modalidad).toBe('contratista');
    const programa = await services.programa.obtener(SESION);
    expect(programa.estados.find((e) => e.actividadId === ACT.formato1)).toMatchObject({ estado: 'completada', completadaAt: T });

    // El otro formato llega con la modalidad prellenada y bloqueada.
    const segundo = await services.formatos.obtener(SESION, ACT.formato2);
    expect(segundo.prellenado['en_calidad_de']).toEqual({ valor: 'contratista' });
    expect(segundo.bloqueados).toContain('en_calidad_de');
  });

  it('la huella del pie depende de los datos y la firma, no del orden de las claves', async () => {
    const base = { codigo: 'SST-FOR-057', version: '4', cedula: '1', enviadoAt: T, firma: { tipo: 'trazo' as const, png: png() } };
    const a = await huellaEnvio({ ...base, datos: { a: '1', b: { valor: 'si', cual: 'x' } } });
    const b = await huellaEnvio({ ...base, datos: { b: { cual: 'x', valor: 'si' }, a: '1' } });
    const c = await huellaEnvio({ ...base, datos: { a: '2', b: { valor: 'si', cual: 'x' } } });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  it('inmutable: un segundo envío o una vista previa después de enviar → 409', async () => {
    const { services, memoria } = montar();
    const origen = { ip: '1.2.3.4', userAgent: null };
    await valor(services.formatos.enviar(SESION, ACT.formato1, { datos: DATOS_SALUD, firma: FIRMA }, origen));
    expect(
      await codigoDeError(services.formatos.enviar(SESION, ACT.formato1, { datos: { ...DATOS_SALUD, rh: 'A+' }, firma: FIRMA }, origen)),
    ).toBe('409 formato_enviado');
    expect(await codigoDeError(services.formatos.vistaPrevia(SESION, ACT.formato1, { datos: DATOS_SALUD, firma: null }))).toBe(
      '409 formato_enviado',
    );
    expect(memoria.formatosRespuestas).toHaveLength(1);
    expect(memoria.formatosRespuestas[0]?.datos['rh']).toBe('O+');
    // El repositorio también rechaza el duplicado (en la base: `unique (trabajador_id, formato_id)` + trigger).
    const repetida = await memoria.repos.formatos.crearRespuesta({
      trabajadorId: TRABAJADOR.id,
      formatoId: F_SALUD,
      datos: {},
      firmaPath: 'x.png',
      pdfPath: 'x.pdf',
      enviadoAt: T,
      ipHash: '0'.repeat(64),
      userAgent: null,
      hashSha256: '0'.repeat(64),
    });
    expect(repetida).toBe('duplicada');
  });

  it('un formato digital no se marca a mano, y la descarga en blanco no cuenta', async () => {
    const { services } = montar();
    expect(await codigoDeError(services.programa.completar(SESION, ACT.formato1))).toBe('409 actividad_automatica');
  });

  it('valida en el servidor: datos incompletos o firma inválida → 400', async () => {
    const { services, memoria } = montar();
    const origen = { ip: '1.2.3.4', userAgent: null };
    expect(
      await codigoDeError(
        services.formatos.enviar(SESION, ACT.formato1, { datos: { ...DATOS_SALUD, diabetes: { valor: 'si' } }, firma: FIRMA }, origen),
      ),
    ).toBe('400 formato_invalido');
    const noPng = `data:image/png;base64,${Buffer.from('no es una imagen, solo texto para la prueba de firma inválida').toString('base64')}`;
    expect(
      await codigoDeError(
        services.formatos.enviar(SESION, ACT.formato1, { datos: DATOS_SALUD, firma: { tipo: 'trazo', imagen: noPng } }, origen),
      ),
    ).toBe('400 firma_invalida');
    expect(memoria.formatosRespuestas).toHaveLength(0);
    expect(memoria.archivosFormatos.size).toBe(0);
  });

  it('vista previa: PDF sin guardar nada', async () => {
    const { services, memoria } = montar();
    const pdf = await valor(services.formatos.vistaPrevia(SESION, ACT.formato1, { datos: DATOS_SALUD, firma: null }));
    expect(pdfComoTexto(pdf.contenido).startsWith('%PDF-')).toBe(true);
    expect(memoria.formatosRespuestas).toHaveLength(0);
    expect(memoria.archivosFormatos.size).toBe(0);
  });

  it('IDOR: el PDF solo lo descarga su dueño', async () => {
    const { services } = montar();
    await valor(services.formatos.enviar(SESION, ACT.formato1, { datos: DATOS_SALUD, firma: FIRMA }, { ip: '1.2.3.4', userAgent: null }));
    const propio = await services.formatos.pdf(SESION, ACT.formato1);
    expect(propio.nombreArchivo).toBe(`SST-FOR-057-${TRABAJADOR.cedula}.pdf`);
    // Otro trabajador de la misma empresa, misma actividad: busca SU respuesta (no hay) → 404.
    expect(await codigoDeError(services.formatos.pdf(sesionDe(OTRO_TRABAJADOR), ACT.formato1))).toBe('404 formato_no_enviado');
    // Otra empresa: la actividad no existe en su programa → 404.
    expect(await codigoDeError(services.formatos.pdf(sesionDe(TRABAJADOR_OTRA_EMPRESA), ACT.formato1))).toBe('404 programa_no_encontrado');
  });
});

// ── Panel admin: acceso restringido y auditado ───────────────────────────────────────────────────────────────

describe('formatos en el panel admin', () => {
  async function conEnvio() {
    const m = montar();
    await valor(m.services.formatos.enviar(SESION, ACT.formato1, { datos: DATOS_SALUD, firma: FIRMA }, { ip: '1.2.3.4', userAgent: null }));
    return m;
  }

  it('el detalle lista los formatos con fecha y hash, sin las respuestas', async () => {
    const { services } = await conEnvio();
    const detalle = await services.admin.detalle(adminDe('consulta'), TRABAJADOR.id);
    expect(detalle.formatos).toEqual([
      {
        formatoId: F_SALUD,
        codigo: 'SST-FOR-057',
        titulo: 'Formato SST-FOR-057',
        sensible: true,
        enviadoAt: T,
        firmaTipo: 'trazo',
        hash: expect.stringMatching(/^[0-9a-f]{64}$/),
      },
      {
        formatoId: F_DATOS,
        codigo: 'TH-FOR-011',
        titulo: 'Formato TH-FOR-011',
        sensible: false,
        enviadoAt: null,
        firmaTipo: null,
        hash: null,
      },
    ]);
    expect(JSON.stringify(detalle)).not.toContain('metformina');
  });

  it('datos de salud: el rol consulta recibe 403 y queda auditado', async () => {
    const { services, memoria } = await conEnvio();
    expect(await codigoDeError(services.admin.enlaceFormato(adminDe('consulta'), TRABAJADOR.id, F_SALUD))).toBe('403 datos_sensibles');
    expect(memoria.auditoria.at(-1)).toMatchObject({
      accion: 'formato_denegado',
      entidad: 'formatos_respuestas',
      detalle: { codigo: 'SST-FOR-057', rol: 'consulta' },
    });
  });

  it('rol SST: enlace firmado de 60 s, auditado, que solo sirve a ese admin y vence', async () => {
    const { services, memoria, reloj } = await conEnvio();
    const sst = adminDe('sst');
    const enlace = await services.admin.enlaceFormato(sst, TRABAJADOR.id, F_SALUD);
    expect(enlace.expiraEnSegundos).toBe(60);
    expect(enlace.url.startsWith('/api/admin/formatos/archivo?t=')).toBe(true);
    expect(memoria.auditoria.at(-1)).toMatchObject({ accion: 'formato_consultado', detalle: { codigo: 'SST-FOR-057', sensible: true } });

    const token = decodeURIComponent(enlace.url.split('?t=')[1] ?? '');
    const pdf = await services.admin.archivoFormato(sst, token);
    expect(sha256(pdf.contenido)).toBe(memoria.formatosRespuestas[0]?.hashSha256);

    // Alterado, de otro admin o con otro rol → no sirve.
    expect(
      await codigoDeError(
        services.admin.archivoFormato(
          sst,
          token.replace(/.$/, (c) => (c === '0' ? '1' : '0')),
        ),
      ),
    ).toBe('410 enlace_vencido');
    expect(await codigoDeError(services.admin.archivoFormato(adminDe('sst', ADMIN_OTRA_EMPRESA), token))).toBe('410 enlace_vencido');
    expect(await codigoDeError(services.admin.archivoFormato(adminDe('consulta'), token))).toBe('403 datos_sensibles');
    reloj.avanzar(61);
    expect(await codigoDeError(services.admin.archivoFormato(sst, token))).toBe('410 enlace_vencido');
  });

  it('otra empresa no ve el formato (404) y un formato sin datos sensibles lo ve el rol consulta', async () => {
    const { services } = await conEnvio();
    expect(await codigoDeError(services.admin.enlaceFormato(adminDe('sst', ADMIN_OTRA_EMPRESA), TRABAJADOR.id, F_SALUD))).toBe(
      '404 trabajador_no_encontrado',
    );
    await valor(
      services.formatos.enviar(
        SESION,
        ACT.formato2,
        { datos: { ciudad: 'Quibdó', acepto: ['acepto'] }, firma: FIRMA },
        { ip: '1.2.3.4', userAgent: null },
      ),
    );
    expect((await services.admin.enlaceFormato(adminDe('consulta'), TRABAJADOR.id, F_DATOS)).expiraEnSegundos).toBe(60);
  });

  it('filtro "formatos pendientes" y CSV de cumplimiento sin respuestas sensibles', async () => {
    const { services } = await conEnvio();
    const admin = adminDe('sst');
    const pendientes = await services.admin.listar(admin, { buscar: undefined, pagina: 1, formatosPendientes: true, incluirPrueba: false });
    // Todos tienen algún formato sin enviar (TRABAJADOR envió solo uno; el contratista, los de su programa).
    expect(pendientes.filas.map((f) => f.id).sort()).toEqual([TRABAJADOR.id, OTRO_TRABAJADOR.id, CONTRATISTA.id].sort());
    await valor(
      services.formatos.enviar(
        SESION,
        ACT.formato2,
        { datos: { ciudad: 'Quibdó', acepto: ['acepto'] }, firma: FIRMA },
        { ip: '1.2.3.4', userAgent: null },
      ),
    );
    const despues = await services.admin.listar(admin, { buscar: undefined, pagina: 1, formatosPendientes: true, incluirPrueba: false });
    expect(despues.filas.map((f) => f.id).sort()).toEqual([OTRO_TRABAJADOR.id, CONTRATISTA.id].sort());

    const csv = await services.admin.exportarCumplimiento(admin);
    expect(csv.contenido).not.toContain('metformina');
    expect(csv.contenido).not.toContain('O+');
  });
  describe('firma escrita (0042)', () => {
    const origen = { ip: '1.2.3.4', userAgent: 'Prueba/1.0' };
    const escrita = (nombre: string) => ({ tipo: 'escrita' as const, nombre, aceptada: true as const });

    it('nombre que no coincide → 400 con el nombre registrado en el mensaje', async () => {
      const { services, memoria } = montar();
      const r = await services.formatos.enviar(SESION, ACT.formato1, { datos: DATOS_SALUD, firma: escrita('Pedro Pérez') }, origen);
      expect(r).toMatchObject({ ok: false, error: { codigo: 'firma_nombre_no_coincide', status: 400 } });
      expect(!r.ok && r.error.message).toContain(TRABAJADOR.nombre);
      expect(memoria.formatosRespuestas).toHaveLength(0);
    });

    it('sin aceptar la casilla → 400 (el contrato lo rechaza)', () => {
      const base = { datos: {}, firma: { tipo: 'escrita', nombre: TRABAJADOR.nombre } };
      expect(EnviarFormatoPayloadSchema.safeParse(base).success).toBe(false);
      expect(EnviarFormatoPayloadSchema.safeParse({ ...base, firma: { ...base.firma, aceptada: false } }).success).toBe(false);
      expect(EnviarFormatoPayloadSchema.safeParse({ ...base, firma: { ...base.firma, aceptada: true } }).success).toBe(true);
    });

    it('un texto suelto sigue siendo un trazo (envíos en cola de antes)', () => {
      const r = EnviarFormatoPayloadSchema.safeParse({ datos: {}, firma: FIRMA_IMAGEN });
      expect(r.success && r.data.firma).toEqual({ tipo: 'trazo', imagen: FIRMA_IMAGEN });
    });

    it('sin tildes, en otras mayúsculas y con espacios dobles pasa; el PDF lleva la leyenda y no hay PNG', async () => {
      const { services, memoria } = montar();
      const r = await valor(
        services.formatos.enviar(SESION, ACT.formato1, { datos: DATOS_SALUD, firma: escrita('  andres  FELIPE castaneda ') }, origen),
      );
      const [guardada] = memoria.formatosRespuestas;
      expect(guardada).toMatchObject({ firmaTipo: 'escrita', firmaPath: null });
      const pdf = memoria.archivosFormatos.get(guardada?.pdfPath ?? '');
      expect(r.hash).toBe(sha256(pdf?.contenido ?? new Uint8Array()));
      // La fuente manuscrita viaja dentro del PDF (subconjunto): pesa más que la firma trazada de la prueba.
      const trazado = montar();
      await valor(trazado.services.formatos.enviar(SESION, ACT.formato1, { datos: DATOS_SALUD, firma: FIRMA }, origen));
      const pdfTrazo = trazado.memoria.archivosFormatos.get(trazado.memoria.formatosRespuestas[0]?.pdfPath ?? '');
      expect(pdf?.contenido.length ?? 0).toBeGreaterThan((pdfTrazo?.contenido.length ?? 0) + 3_000);
      expect(leyendaFirmaEscrita(TRABAJADOR.nombre, '1020300777', T)).toBe(
        `Firmado electrónicamente por ${TRABAJADOR.nombre} · CC 1.020.300.777 · 06/12/2026 16:30`,
      );
      expect([...memoria.archivosFormatos.keys()].some((k) => k.endsWith('.png'))).toBe(false);
    });

    it('el trazo sigue guardándose como trazo y la vista previa de la escrita valida el nombre', async () => {
      const { services, memoria } = montar();
      await valor(services.formatos.enviar(SESION, ACT.formato1, { datos: DATOS_SALUD, firma: FIRMA }, origen));
      expect(memoria.formatosRespuestas[0]).toMatchObject({ firmaTipo: 'trazo' });
      const otro = montar();
      const previa = await otro.services.formatos.vistaPrevia(SESION, ACT.formato1, { datos: DATOS_SALUD, firma: escrita('Otra Persona') });
      expect(previa).toMatchObject({ ok: false, error: { codigo: 'firma_nombre_no_coincide' } });
    });

    it('la huella distingue la firma escrita de la trazada', async () => {
      const base = { codigo: 'X', version: '1', cedula: '1', enviadoAt: T, datos: { a: '1' } };
      const trazo = await huellaEnvio({ ...base, firma: { tipo: 'trazo', png: png() } });
      const escritaH = await huellaEnvio({ ...base, firma: { tipo: 'escrita', nombre: 'Ana' } });
      expect(escritaH).not.toBe(trazo);
    });
  });
});
