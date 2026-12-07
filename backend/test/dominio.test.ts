import { describe, expect, it } from 'vitest';
import { gruposCompletos, pasoActual, seleccionCompleta, textoAbiertoCompleto } from '@volador/shared/reglas';
import { normalizarFechaCsv, normalizarNit, porcentajeCumplimiento, urlRetornoEnlace } from '../src/dominio/admin.ts';
import { combinarSemaforos } from '../src/dominio/contratistas.ts';
import { urlHlsStream } from '../src/dominio/cursos.ts';
import { igualesHex } from '../src/lib/crypto.ts';
import { escaparHtml } from '../src/lib/html.ts';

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
    expect(urlHlsStream('customer-x', 'f'.repeat(32))).toBe(`https://customer-x.cloudflarestream.com/${'f'.repeat(32)}/manifest/video.m3u8`);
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
  const paso = (p: 'video' | 'evaluacion' | 'peligros' | 'asistencia', estado: 'pendiente' | 'en_progreso' | 'completada') => ({ paso: p, estado });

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
});
