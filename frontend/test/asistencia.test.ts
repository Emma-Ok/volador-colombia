import { describe, expect, it } from 'vitest';
import type { AsistenciaRegistrada, EstadoPaso, FormularioPublico, PreregistroPersona } from '@volador/shared';
import { leerFormularioAsistencia } from '@volador/shared/asistencia';
import { FORMULARIO_EJEMPLO } from '../src/modules/admin/data/admin.asistencia.data';
import {
  asistenciasPorModulo,
  borradorDeFicha,
  cambiosDeFicha,
  leerFormularioEscrito,
  nuevoOrden,
  problemaRango,
  rangoDelMes,
} from '../src/modules/admin/lib/asistencia';
import { asistenciaContent as texts } from '../src/modules/sst/data/asistencia.data';
import { induccionContent } from '../src/modules/sst/data/induccion.data';
import {
  aPreregistro,
  erroresDePreregistro,
  mensajeResultado,
  motivoPendiente,
  OTRA_EMPRESA,
  preregistroInicial,
  respuestasIniciales,
  tusDatos,
} from '../src/modules/sst/lib/asistencia';
import { esPasoPropio, resumenPasos } from '../src/modules/sst/lib/programa';

const formulario: Pick<FormularioPublico, 'campos'> = {
  campos: [
    { id: 'nombre', tipo: 'precargado', campo: 'nombre', etiqueta: 'Nombre', obligatorio: true },
    { id: 'empresa', tipo: 'precargado', campo: 'empresa', etiqueta: 'Empresa', obligatorio: true },
    { id: 'cargo', tipo: 'precargado', campo: 'cargo', etiqueta: 'Cargo', obligatorio: true },
    { id: 'fecha', tipo: 'fecha', etiqueta: 'Fecha', obligatorio: true, valorPorDefecto: 'hoy' },
    { id: 'otra_fecha', tipo: 'fecha', etiqueta: 'Otra fecha', obligatorio: false },
  ],
};

describe('asistencia en el portal', () => {
  it('abre con la fecha de hoy solo donde el formulario lo pide', () => {
    expect(respuestasIniciales(formulario, '2026-12-15')).toEqual({ fecha: '2026-12-15' });
    const modalidad = {
      id: 'modalidad',
      tipo: 'opcion_unica',
      etiqueta: 'M',
      obligatorio: true,
      opciones: ['Presencial', 'Virtual'],
    } as const;
    const campos: FormularioPublico['campos'] = [{ ...modalidad, opciones: [...modalidad.opciones], valorPorDefecto: 'Virtual' }];
    expect(respuestasIniciales({ campos }, '2026-12-15')).toEqual({ modalidad: 'Virtual' });
  });

  it('"Tus datos" muestra solo lo que pide el formulario y ya se sabe', () => {
    const datos = { nombre: 'Persona Uno', documento: '123', empresa: 'Volador', cargo: null, correo: 'uno@example.com' };
    expect(tusDatos(formulario, datos)).toBe('Persona Uno · Volador');
  });

  it('pide y envía solo los datos que faltan', () => {
    const vacio = preregistroInicial([{ id: 'e1', nombre: 'Volador' }]);
    expect(erroresDePreregistro([], vacio, texts.errores)).toEqual({});
    expect(aPreregistro([], vacio)).toBeUndefined();
    expect(erroresDePreregistro(['empresa', 'correo'], { ...vacio, correo: 'sin-arroba' }, texts.errores)).toEqual({
      empresa: texts.errores.empresa,
      correo: texts.errores.correo,
    });
    expect(aPreregistro(['empresa', 'cargo'], { ...vacio, empresa: 'e1', cargo: ' Guía ' })).toEqual({
      empresa: { empresaOrigenId: 'e1' },
      cargo: 'Guía',
    });
  });

  it('«Otro» pide el nombre; sin empresas en la lista es la única opción', () => {
    const otro = preregistroInicial([]);
    expect(otro.empresa).toBe(OTRA_EMPRESA);
    expect(erroresDePreregistro(['empresa'], otro, texts.errores)).toEqual({ otraEmpresa: texts.errores.otraEmpresa });
    expect(aPreregistro(['empresa'], { ...otro, otraEmpresa: ' Temporal X ' })).toEqual({ empresa: { otro: 'Temporal X' } });
  });

  it('dice el puntaje y si aprobó; sin calificación no dice nada', () => {
    const base = { alertas: [], bloqueada: false, registrada: true };
    expect(mensajeResultado({ ...base, puntaje: 80, aprobado: true }, 70, texts)).toBe('Puntaje: 80 de 100. Aprobaste (mínimo 70).');
    expect(mensajeResultado({ ...base, puntaje: 50, aprobado: false }, 70, texts)).toContain('No alcanzaste el mínimo de 70.');
    expect(mensajeResultado({ ...base, puntaje: null, aprobado: null }, undefined, texts)).toBe('');
    // Informativa (mínimo 0): solo el puntaje.
    expect(mensajeResultado({ ...base, puntaje: 50, aprobado: true }, 0, texts)).toBe('Puntaje: 50 de 100.');
    expect(motivoPendiente({ ...base, puntaje: 50, aprobado: false, registrada: false }, texts).titulo).toBe(texts.noAprobadoTitulo);
    expect(motivoPendiente({ ...base, puntaje: null, aprobado: null, bloqueada: true, registrada: false }, texts).titulo).toBe(
      texts.bloqueadaTitulo,
    );
  });

  it('la asistencia con formulario es un paso propio en el resumen del módulo', () => {
    const modulo = induccionContent.programa.modulo;
    const video: EstadoPaso = { paso: 'video', estado: 'completada', completadaAt: null };
    const asistencia: EstadoPaso = { paso: 'asistencia', estado: 'pendiente', completadaAt: null };
    expect(esPasoPropio(asistencia)).toBe(false);
    expect(resumenPasos([video, asistencia], modulo)).toBe('Asistencia registrada');
    expect(resumenPasos([video, { ...asistencia, conFormulario: true }], modulo)).toBe('Video ✓ · Asistencia pendiente');
  });
});

describe('asistencia en el panel', () => {
  it('el ejemplo del editor es un formulario válido', () => {
    expect(leerFormularioAsistencia(structuredClone(FORMULARIO_EJEMPLO)).ok).toBe(true);
  });

  it('distingue el texto vacío del JSON mal escrito, y `null` no quita el formulario', () => {
    expect(leerFormularioEscrito('  ')).toEqual({ ok: false, motivo: 'vacio' });
    expect(leerFormularioEscrito('null')).toEqual({ ok: false, motivo: 'vacio' });
    expect(leerFormularioEscrito('{"titulo": }')).toEqual({ ok: false, motivo: 'jsonInvalido' });
    expect(leerFormularioEscrito('{"titulo":"A"}')).toEqual({ ok: true, formulario: { titulo: 'A' } });
  });

  it('valida el rango antes de descargar', () => {
    expect(rangoDelMes('2026-12-15')).toEqual({ desde: '2026-12-01', hasta: '2026-12-15' });
    expect(problemaRango('', '2026-12-15')).toBe('faltan');
    expect(problemaRango('2026-12-16', '2026-12-15')).toBe('alReves');
    expect(problemaRango('2026-12-15', '2026-12-15')).toBeNull();
  });

  it('agrupa por módulo sin cambiar el orden', () => {
    const asistencia = (id: string, moduloId: string) => ({ id, moduloId, moduloTitulo: `Módulo ${moduloId}` }) as AsistenciaRegistrada;
    const grupos = asistenciasPorModulo([asistencia('3', 'b'), asistencia('2', 'a'), asistencia('1', 'b')]);
    expect(grupos.map((g) => [g.moduloTitulo, g.asistencias.map((a) => a.id)])).toEqual([
      ['Módulo b', ['3', '1']],
      ['Módulo a', ['2']],
    ]);
  });

  it('sube y baja una empresa con la posición que espera la API', () => {
    const empresas = ['a', 'b', 'c'].map((id, i) => ({ id, nombre: id, orden: i + 1, activo: true }));
    expect(nuevoOrden(empresas, 'b', -1)).toBe(1);
    expect(nuevoOrden(empresas, 'b', 1)).toBe(3);
  });

  it('corregir el pre-registro envía solo lo que cambió y no deja vaciar un dato', () => {
    const persona: PreregistroPersona = {
      personaId: 'p1',
      cargo: 'Guía',
      correo: null,
      empresaContratista: null,
      empresaOrigenId: null,
      empresaOrigenOtro: 'Acme',
      empresas: [{ id: 'e1', nombre: 'Volador' }],
    };
    const b = borradorDeFicha(persona);
    expect(b).toEqual({ empresa: OTRA_EMPRESA, otraEmpresa: 'Acme', cargo: 'Guía', correo: '' });
    expect(cambiosDeFicha(persona, b)).toEqual({ cambios: null });
    expect(cambiosDeFicha(persona, { ...b, empresa: 'e1', correo: ' a@b.co ' })).toEqual({
      cambios: { empresa: { empresaOrigenId: 'e1' }, correo: 'a@b.co' },
    });
    expect(cambiosDeFicha(persona, { ...b, otraEmpresa: 'Acme SAS' })).toEqual({ cambios: { empresa: { otro: 'Acme SAS' } } });
    expect(cambiosDeFicha(persona, { ...b, empresa: '', cargo: ' ', correo: 'x' })).toEqual({
      errores: { empresa: true, cargo: true, correo: true },
    });
  });
});
