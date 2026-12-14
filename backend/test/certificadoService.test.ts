import type { SesionTrabajador } from '@volador/shared';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { AppError } from '../src/dominio/errores.ts';
import { enmascararCedula, fechaBogota, generarCodigoCertificado, urlVerificacion } from '../src/dominio/certificados.ts';
import { fechaDDMMAAAA, formatearCedula, intensidadEnTexto } from '../src/aplicacion/certificadoPdf.ts';
import { createServices } from '../src/aplicacion/index.ts';
import {
  CONFIG_PRUEBAS,
  CURSO,
  EMPRESA,
  OTRO_TRABAJADOR,
  PROGRAMA,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
  uuid,
  esErr,
} from './fakes.ts';

const SESION: SesionTrabajador = {
  trabajadorId: TRABAJADOR.id,
  empresaId: TRABAJADOR.empresaId,
  nombre: TRABAJADOR.nombre,
  audiencia: 'trabajador',
};
const SESION_OTRO: SesionTrabajador = {
  trabajadorId: OTRO_TRABAJADOR.id,
  empresaId: OTRO_TRABAJADOR.empresaId,
  nombre: OTRO_TRABAJADOR.nombre,
  audiencia: 'trabajador',
};
const INTENTO = { id: uuid(9000), puntaje: 9, total: 10 };
/** Emisión por programa: el certificado sale al completar todas sus actividades obligatorias. */
const EMISION = {
  programa: { id: PROGRAMA.id, nombre: PROGRAMA.nombre, proyecto: PROGRAMA.proyecto },
  cursoId: CURSO.id,
  requierePeligros: false,
} as const;
const TITULO = 'Inducción SG-SST · Proyecto Cobrasco';

function montar(bytesAleatorios?: (n: number) => Uint8Array) {
  // 00:30 en UTC del 1 de enero = 31 de diciembre en Bogotá (UTC−5).
  const reloj = relojEn('2027-01-01T00:30:00.000Z');
  const memoria = crearRepositoriosEnMemoria(reloj.ahora);
  const services = createServices(memoria.repos, {
    ...CONFIG_PRUEBAS,
    ahora: reloj.ahora,
    ...(bytesAleatorios ? { bytesAleatorios } : {}),
  });
  return { ...memoria, servicio: services.certificado };
}

async function rechazo(promesa: Promise<unknown>): Promise<AppError> {
  const error = await promesa.then(
    (v) => (esErr(v) ? v.error : null),
    (e: unknown) => e,
  );
  if (!(error instanceof AppError)) throw new Error('se esperaba un AppError');
  return error;
}

describe('reglas del certificado', () => {
  it('código: VC-año-8 caracteres sin ambiguos (sin 0/O/1/I)', () => {
    const momento = new Date('2026-12-05T15:00:00.000Z');
    for (let i = 0; i < 200; i++) expect(generarCodigoCertificado(momento)).toMatch(/^VC-2026-[A-HJ-NP-Z2-9]{8}$/);
    // Cada byte elige un símbolo del alfabeto de 32 (0 → 'A', 31 → '9').
    expect(generarCodigoCertificado(momento, (n) => new Uint8Array(n).fill(31))).toBe('VC-2026-99999999');
    expect(generarCodigoCertificado(momento, (n) => new Uint8Array(n).fill(32))).toBe('VC-2026-AAAAAAAA');
  });

  it('fecha y año en America/Bogota', () => {
    expect(fechaBogota(new Date('2027-01-01T00:30:00.000Z'))).toBe('2026-12-31');
    expect(generarCodigoCertificado(new Date('2027-01-01T00:30:00.000Z'))).toMatch(/^VC-2026-/);
    expect(fechaDDMMAAAA('2026-12-05')).toBe('05/12/2026');
  });

  it('cédula enmascarada y con separador de miles', () => {
    expect(enmascararCedula('1020300777')).toBe('****0777');
    expect(formatearCedula('123456789')).toBe('123.456.789');
  });

  it('intensidad horaria en letras y cifra', () => {
    expect(intensidadEnTexto(2)).toBe('dos (2) horas');
    expect(intensidadEnTexto(1)).toBe('una (1) hora');
    expect(intensidadEnTexto(1.5)).toBe('1,5 horas');
    expect(intensidadEnTexto(16)).toBe('16 horas');
  });

  it('URL de verificación sin barras dobles', () => {
    expect(urlVerificacion('http://localhost:4321/', 'VC-2026-ABCDEFGH')).toBe('http://localhost:4321/verificar/VC-2026-ABCDEFGH');
  });
});

describe('certificadoService', () => {
  it('emite con snapshot inmutable, sube el PDF a <empresa>/<codigo>.pdf y es idempotente', async () => {
    const { servicio, certificados, archivos } = montar();
    const primero = await servicio.emitir({ trabajadorId: TRABAJADOR.id, ...EMISION, intento: INTENTO });
    expect(primero.codigo).toMatch(/^VC-2026-[A-HJ-NP-Z2-9]{8}$/);
    expect(primero.datos).toEqual({
      empresa: EMPRESA.nombre,
      nit: EMPRESA.nit,
      nombre: TRABAJADOR.nombre,
      cedula: TRABAJADOR.cedula,
      cargo: TRABAJADOR.cargo,
      tipo: TRABAJADOR.tipo,
      curso: TITULO,
      puntaje: 9,
      total: 10,
      fecha: '2026-12-31',
      responsable_sst: EMPRESA.responsableSst,
      representante_legal: EMPRESA.representanteLegal,
      responsable_sst_cargo: null,
      representante_legal_cargo: null,
      imagenes: { logo: null, firma_sst: null, firma_representante: null },
      requiere_peligros: false,
      vence_el: '2027-12-30',
      intensidad_horas: 2,
    });
    const ruta = `${EMPRESA.id}/${primero.codigo}.pdf`;
    expect(primero.pdfPath).toBe(ruta);
    expect(certificados[0]?.pdfPath).toBe(ruta);

    const pdf = archivos.get(ruta);
    if (!pdf) throw new Error('no se subió el PDF');
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-');
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBe(1);
    const { width, height } = doc.getPage(0).getSize();
    expect([Math.round(width), Math.round(height)]).toEqual([842, 595]); // A4 horizontal
    expect(doc.getTitle()).toBe(`Certificado ${primero.codigo} · Andrés Felipe Castañeda`);

    const segundo = await servicio.emitir({ trabajadorId: TRABAJADOR.id, ...EMISION, intento: { ...INTENTO, puntaje: 10 } });
    expect(segundo.codigo).toBe(primero.codigo);
    expect(certificados[0]).toMatchObject({ programaId: PROGRAMA.id, cursoId: CURSO.id });
    expect(segundo.datos.puntaje).toBe(9);
    expect(certificados).toHaveLength(1);
  });

  it('si el código aleatorio choca, genera otro', async () => {
    let llamada = 0;
    // Dos primeras emisiones con el mismo código: la segunda debe reintentar con otro.
    const { servicio, certificados } = montar((n) => new Uint8Array(n).fill(llamada++ < 2 ? 0 : 5));
    await servicio.emitir({ trabajadorId: TRABAJADOR.id, ...EMISION, intento: INTENTO });
    await servicio.emitir({ trabajadorId: OTRO_TRABAJADOR.id, ...EMISION, intento: INTENTO });
    expect(certificados.map((c) => c.codigo)).toEqual(['VC-2026-AAAAAAAA', 'VC-2026-FFFFFFFF']);
  });

  it('PDF solo para el dueño; se regenera si falta en Storage', async () => {
    const { servicio, archivos } = montar();
    const { codigo } = await servicio.emitir({ trabajadorId: TRABAJADOR.id, ...EMISION, intento: INTENTO });
    archivos.clear();
    const pdf = await servicio.pdfDelDueno(SESION, codigo);
    expect(pdf.nombreArchivo).toBe('certificado-123456789.pdf');
    expect(new TextDecoder().decode(pdf.contenido.slice(0, 4))).toBe('%PDF');
    expect(archivos.size).toBe(1);

    const ajeno = await rechazo(servicio.pdfDelDueno(SESION_OTRO, codigo));
    expect([ajeno.status, ajeno.codigo]).toEqual([403, 'certificado_ajeno']);
    expect((await rechazo(servicio.pdfDelDueno(SESION, 'VC-2026-ZZZZZZZZ'))).status).toBe(404);
    expect((await rechazo(servicio.pdfDelDueno(SESION, '../../etc'))).status).toBe(404);
  });

  it('verificación pública: datos mínimos y cédula enmascarada; revocado → valido false; inexistente → 404', async () => {
    const { servicio, certificados } = montar();
    const { codigo } = await servicio.emitir({ trabajadorId: OTRO_TRABAJADOR.id, ...EMISION, intento: INTENTO });
    const publico = await servicio.verificar(codigo);
    expect(publico).toEqual({
      codigo,
      valido: true,
      nombre: 'Laura Peña Ruiz',
      cedulaEnmascarada: '****0777',
      curso: TITULO,
      empresa: EMPRESA.nombre,
      fecha: '2026-12-31',
      revocadoFecha: null,
      venceEl: '2027-12-30',
      empresaContratista: null,
    });
    expect(JSON.stringify(publico)).not.toContain(OTRO_TRABAJADOR.cedula);

    const emitido = certificados[0];
    if (!emitido) throw new Error('no se emitió');
    certificados[0] = { ...emitido, revocado: true };
    expect((await servicio.verificar(codigo)).valido).toBe(false);

    const inexistente = await rechazo(servicio.verificar('VC-2026-ZZZZZZZZ'));
    expect([inexistente.status, inexistente.codigo]).toEqual([404, 'certificado_no_encontrado']);
  });

  it('un fallo al publicar el PDF no impide emitir el certificado', async () => {
    const reloj = relojEn('2026-12-05T15:00:00.000Z');
    const memoria = crearRepositoriosEnMemoria(reloj.ahora);
    const archivos = {
      ...memoria.repos.archivos,
      subirPdf: async () => {
        throw new Error('storage caído');
      },
    };
    const { certificado } = createServices({ ...memoria.repos, archivos }, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
    const emitido = await certificado.emitir({ trabajadorId: TRABAJADOR.id, ...EMISION, intento: INTENTO });
    expect(emitido.pdfPath).toBeNull();
    expect(memoria.certificados).toHaveLength(1);
  });
});
