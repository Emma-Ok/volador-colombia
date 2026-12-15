import { describe, expect, it } from 'vitest';
import { gruposCompletos, pasoActual, seleccionCompleta, textoAbiertoCompleto } from '@volador/shared/reglas';
import { normalizarFechaCsv, normalizarNit, porcentajeCumplimiento, urlRetornoEnlace } from '../src/dominio/admin.ts';
import { combinarSemaforos } from '../src/dominio/contratistas.ts';
import { urlHlsStream } from '../src/dominio/cursos.ts';
import { igualesHex } from '../src/lib/crypto.ts';
import { escaparHtml } from '../src/lib/html.ts';
import { resumirPrograma } from '../src/dominio/contenido.ts';
import type { ProgramaEmpresa } from '../src/puertos/programa.ts';
import { calcularCampos, validarCampo, type CampoFormato, type EsquemaFormato } from '@volador/shared/formatos-reglas';

describe('reglas puras del dominio', () => {
  it('importación CSV: fechas dd/mm/aaaa → aaaa-mm-dd y NIT sin espacios', () => {
    expect(normalizarFechaCsv(' 5/3/2010 ')).toBe('2010-03-05');
    expect(normalizarFechaCsv('2010-03-15')).toBe('2010-03-15');
    expect(normalizarFechaCsv('ayer')).toBe('ayer');
    expect(normalizarNit('900 123 456-7')).toBe('900123456-7');
    expect(normalizarNit('abc')).toBeNull();
  });

  it('porcentaje de cumplimiento con un decimal y 0 sin trabajadores', () => {
    expect(porcentajeCumplimiento(1, 3)).toBe(33.3);
    expect(porcentajeCumplimiento(0, 0)).toBe(0);
  });

  it('el enlace del correo del admin vuelve a /admin/auth/confirmar con la solicitud codificada', () => {
    expect(urlRetornoEnlace('https://portal.test/', 'a b')).toBe('https://portal.test/admin/auth/confirmar?solicitud=a%20b');
  });

  it('semáforo del contratista: la alerta manda; sin requisitos queda pendiente', () => {
    expect(combinarSemaforos(['ok', 'revision', 'alerta'])).toBe('alerta');
    expect(combinarSemaforos(['ok', 'ok'])).toBe('ok');
    expect(combinarSemaforos([])).toBe('pendiente');
  });

  it('URL HLS de Stream con el código de cliente', () => {
    expect(urlHlsStream('customer-x', 'f'.repeat(32))).toBe(
      `https://customer-x.cloudflarestream.com/${'f'.repeat(32)}/manifest/video.m3u8`,
    );
  });

  it('utilidades: comparación de hex en tiempo constante y HTML escapado', () => {
    expect(igualesHex('ab12', 'ab12')).toBe(true);
    expect(igualesHex('ab12', 'ab13')).toBe(false);
    expect(igualesHex('ab', 'ab12')).toBe(false);
    expect(escaparHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });
});

describe('reglas de respuesta compartidas (shared/reglas: navegador y servidor)', () => {
  it('cuántas opciones exige cada tipo', () => {
    expect(seleccionCompleta('unica', 1, null)).toBe(true);
    expect(seleccionCompleta('unica', 2, null)).toBe(false);
    expect(seleccionCompleta('multiple_exacta', 1, null)).toBe(true);
    expect(seleccionCompleta('multiple_exacta', 0, null)).toBe(false);
    expect(seleccionCompleta('multiple_n', 2, 2)).toBe(true);
    expect(seleccionCompleta('multiple_n', 3, 2)).toBe(false);
  });

  it('grupos: cada uno con exactamente las que pide; abierta: texto sin contar espacios', () => {
    const grupos = [
      { id: 'a', seleccionar: 1 },
      { id: 'b', seleccionar: 2 },
    ];
    expect(gruposCompletos(grupos, (id) => (id === 'a' ? 1 : 2))).toBe(true);
    expect(gruposCompletos(grupos, (id) => (id === 'a' ? 1 : 1))).toBe(false);
    expect(textoAbiertoCompleto('  hola ')).toBe(true);
    expect(textoAbiertoCompleto('   ')).toBe(false);
    expect(textoAbiertoCompleto(undefined)).toBe(false);
  });
});

describe('pasoActual (shared/reglas: retoma de un módulo en el servidor y en el navegador)', () => {
  const paso = (p: 'video' | 'evaluacion' | 'peligros' | 'asistencia', estado: 'pendiente' | 'en_progreso' | 'completada') => ({
    paso: p,
    estado,
  });

  it('el primer paso sin completar, en orden', () => {
    expect(pasoActual([paso('video', 'en_progreso'), paso('evaluacion', 'pendiente'), paso('asistencia', 'pendiente')])).toBe('video');
    expect(pasoActual([paso('video', 'completada'), paso('evaluacion', 'en_progreso'), paso('peligros', 'pendiente')])).toBe('evaluacion');
    expect(pasoActual([paso('video', 'completada'), paso('evaluacion', 'completada'), paso('peligros', 'pendiente')])).toBe('peligros');
  });

  it('la asistencia no se retoma: solo ella pendiente (o nada) → completado', () => {
    expect(pasoActual([paso('video', 'completada'), paso('asistencia', 'pendiente')])).toBe('completado');
    expect(pasoActual([paso('video', 'completada'), paso('asistencia', 'completada')])).toBe('completado');
    expect(pasoActual([])).toBe('completado');
  });

  it('con formulario, la asistencia es un paso más: se retoma después del video', () => {
    const asistencia = (estado: 'pendiente' | 'completada') => ({ ...paso('asistencia', estado), conFormulario: true as const });
    const video = paso('video', 'completada');
    expect(pasoActual([video, asistencia('pendiente'), paso('evaluacion', 'pendiente')])).toBe('asistencia');
    expect(pasoActual([video, asistencia('completada'), paso('evaluacion', 'pendiente')])).toBe('evaluacion');
    expect(pasoActual([video, asistencia('completada')])).toBe('completado');
  });
});

describe('resumirPrograma: cambios de módulos y documentos entre versiones', () => {
  const base = { seccionId: 's', codigo: null, descripcion: null, orden: 1, obligatoria: true, dependeDe: null } as const;
  const modulo = (id: string, config: { evaluacion: boolean; peligros: boolean }, cursoId = '00000000-0000-4000-8000-000000000001') =>
    ({ ...base, id, tipo: 'modulo', titulo: 'Inducción', cursoId, config }) as const;
  const documento = (
    id: string,
    config: { vigenciaDias: number | null; permiteNoPosee: boolean; dosis: { vacuna_tetano?: number } | null },
  ) => ({ ...base, id, tipo: 'documento', titulo: 'Vacunas', config: { requisito: 'vacunas', ...config } }) as const;
  const programa = (version: number, actividades: ProgramaEmpresa['secciones'][number]['actividades']): ProgramaEmpresa => ({
    id: `p${version}`,
    nombre: 'Ingreso',
    proyecto: null,
    empresaId: 'e',
    audiencia: 'contratista',
    version,
    estado: version === 1 ? 'publicado' : 'borrador',
    publicadoAt: null,
    secciones: [{ id: 's', nombre: 'Sección', descripcion: null, orden: 1, actividades }],
    claves: Object.fromEntries(actividades.map((a) => [a.id, a.id.slice(1)])),
    formularios: {},
  });

  it('módulo: otro curso, con/sin evaluación y peligros', () => {
    const antes = programa(1, [modulo('am', { evaluacion: true, peligros: false })]);
    const despues = programa(2, [modulo('bm', { evaluacion: false, peligros: true }, '00000000-0000-4000-8000-000000000002')]);
    expect(resumirPrograma(antes, despues, []).modificadas).toEqual([
      'Inducción: otro curso (video y evaluación), sin evaluación, con peligros',
    ]);
  });

  it('documento: vigencia, "No poseo" y dosis; sin cambios no aparece', () => {
    const antes = programa(1, [documento('ad', { vigenciaDias: null, permiteNoPosee: true, dosis: { vacuna_tetano: 1 } })]);
    const despues = programa(2, [documento('bd', { vigenciaDias: 30, permiteNoPosee: false, dosis: { vacuna_tetano: 2 } })]);
    expect(resumirPrograma(antes, despues, []).modificadas).toEqual(['Vacunas: vigencia 30 días, sin "No poseo", vacunas / dosis']);
    expect(
      resumirPrograma(antes, programa(2, [documento('bd', { vigenciaDias: null, permiteNoPosee: true, dosis: { vacuna_tetano: 1 } })]), [])
        .modificadas,
    ).toEqual([]);
  });
});

describe('validarCampo y calcularCampos (shared/formatos-reglas: navegador y servidor)', () => {
  const campo = (tipo: CampoFormato['tipo'], extra: Partial<CampoFormato> = {}): CampoFormato => ({
    id: 'c',
    etiqueta: 'C',
    tipo,
    obligatorio: true,
    ...extra,
  });

  it('número: coma decimal, decimales permitidos y rango', () => {
    const talla = campo('numero', { decimales: 2, min: 1, max: 2.5 });
    expect(validarCampo(talla, '1,70')).toEqual({ valor: 1.7 });
    expect(validarCampo(talla, '1,705')).toEqual({ error: 'invalido' });
    expect(validarCampo(talla, '3')).toEqual({ error: 'fuera_de_rango' });
    expect(validarCampo(talla, '  ')).toEqual({ error: 'obligatorio' });
  });

  it('selección con "¿cuál?": solo opciones del campo y el detalle cuando la opción lo pide', () => {
    const sel = campo('seleccion', {
      opciones: [
        { valor: 'a', etiqueta: 'A' },
        { valor: 'otra', etiqueta: 'Otra', pideCual: true },
      ],
    });
    expect(validarCampo(sel, { valor: 'a', cual: 'x' })).toEqual({ valor: { valor: 'a' } });
    expect(validarCampo(sel, { valor: 'otra' })).toEqual({ error: 'cual_obligatorio' });
    expect(validarCampo(sel, { valor: 'otra', cual: ' ruta ' })).toEqual({ valor: { valor: 'otra', cual: 'ruta' } });
    expect(validarCampo(sel, { valor: 'z' })).toEqual({ error: 'invalido' });
    expect(validarCampo(campo('si_no_cual'), { valor: 'no', cual: 'x' })).toEqual({ valor: { valor: 'no' } });
  });

  it('fechas, casillas y opcional vacío', () => {
    expect(validarCampo(campo('fechas', { max: 2 }), ['2020-01-01', '', '2021-02-03'])).toEqual({ valor: ['2020-01-01', '2021-02-03'] });
    expect(validarCampo(campo('fechas', { max: 1 }), ['2020-01-01', '2021-02-03'])).toEqual({ error: 'fuera_de_rango' });
    expect(validarCampo(campo('casillas', { opciones: [{ valor: 'acepto', etiqueta: 'Acepto' }] }), ['acepto', 'acepto'])).toEqual({
      valor: ['acepto'],
    });
    expect(validarCampo(campo('texto', { obligatorio: false }), '')).toEqual({});
  });

  it('calculados: edad e IMC (con su clasificación); sin datos no hay valor', () => {
    const esquema = {
      secciones: [
        {
          id: 's',
          titulo: 'S',
          campos: [
            campo('calculado', { id: 'edad', calculo: { tipo: 'edad', desde: 'nac' } }),
            campo('calculado', { id: 'imc', calculo: { tipo: 'imc', peso: 'peso', talla: 'talla' } }),
            campo('calculado', { id: 'oms', calculo: { tipo: 'clasificacion_oms', peso: 'peso', talla: 'talla' } }),
          ],
        },
      ],
    } as unknown as EsquemaFormato;
    expect(calcularCampos(esquema, { nac: '2000-06-15', peso: '70', talla: '1,75' }, '2026-06-14')).toEqual({
      edad: 25,
      imc: 22.86,
      oms: 'Normal',
    });
    expect(calcularCampos(esquema, { nac: 'x', peso: '' }, '2026-06-14')).toEqual({});
  });
});
