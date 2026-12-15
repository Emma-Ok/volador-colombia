import {
  FormularioAsistencia,
  PreregistroPayload,
  RangoAsistencias,
  SeleccionEmpresa,
  aFormularioPublico,
  asistenciaValida,
  barajarOpciones,
  calificarAsistencia,
  erroresDeAsistencia,
  interpolarFormulario,
  interpolarProyecto,
  leerFormularioAsistencia,
  precargadosFaltantes,
  soloRespuestasDelFormulario,
} from '@volador/shared';
import { describe, expect, it } from 'vitest';

const ENTRADA = {
  titulo: 'Asistencia · {proyecto}',
  campos: [
    { id: 'nombre', etiqueta: 'Nombre', tipo: 'precargado', campo: 'nombre' },
    { id: 'empresa', etiqueta: 'Empresa', tipo: 'precargado', campo: 'empresa' },
    { id: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', valorPorDefecto: 'hoy' },
    {
      id: 'p1',
      etiqueta: '¿Qué haces en {proyecto}?',
      tipo: 'opcion_unica',
      opciones: ['Avisar', 'Seguir'],
      correcta: 'Avisar',
      puntos: 1,
    },
    { id: 'p2', etiqueta: '¿A quién avisas?', tipo: 'opcion_unica', opciones: ['A SST', 'A nadie'], correcta: 'A SST' },
    { id: 'claro', etiqueta: '¿Quedó claro?', tipo: 'si_no', opciones: ['Sí', 'No', 'Parcialmente'], alertaSi: ['No', 'Parcialmente'] },
    { id: 'epp', etiqueta: 'EPP', tipo: 'casillas', opciones: ['Casco', 'Botas'], todasObligatorias: true },
    { id: 'acepto', etiqueta: 'Declaración', tipo: 'aceptacion', texto: 'Participé en {proyecto}.' },
  ],
  calificacion: { notaMinima: 80, bloqueante: true },
};
const FORMULARIO = FormularioAsistencia.parse(ENTRADA);
const SIN_NOTA = FormularioAsistencia.parse({ ...ENTRADA, calificacion: null });
const BIEN = { fecha: '2026-12-15', p1: 'Avisar', p2: 'A SST', claro: 'Sí', epp: ['Casco', 'Botas'], acepto: true };

describe('calificarAsistencia', () => {
  it('todo bien → 100, aprobado y sin alertas', () => {
    expect(calificarAsistencia(FORMULARIO, BIEN)).toEqual({ puntaje: 100, aprobado: true, alertas: [], bloqueada: false });
  });

  it('todo mal → 0, no aprobado y una alerta por pregunta', () => {
    const r = calificarAsistencia(FORMULARIO, { ...BIEN, p1: 'Seguir', p2: 'A nadie' });
    expect(r).toMatchObject({ puntaje: 0, aprobado: false });
    expect(r.alertas).toHaveLength(2);
  });

  it('la mitad → 50; los puntos pesan y se redondea', () => {
    expect(calificarAsistencia(FORMULARIO, { ...BIEN, p2: 'A nadie' }).puntaje).toBe(50);
    const pesada = FormularioAsistencia.parse({
      ...ENTRADA,
      campos: ENTRADA.campos.map((c) => (c.id === 'p1' ? { ...c, puntos: 2 } : c)),
    });
    expect(calificarAsistencia(pesada, { ...BIEN, p2: 'A nadie' }).puntaje).toBe(67);
  });

  it('sin calificación → puntaje y aprobado null, pero las alertas salen', () => {
    expect(calificarAsistencia(SIN_NOTA, { ...BIEN, p1: 'Seguir', claro: 'No' })).toEqual({
      puntaje: null,
      aprobado: null,
      alertas: ['Por reforzar: ¿Qué haces en {proyecto}?', '¿Quedó claro?: No'],
      bloqueada: false,
    });
  });

  it('cada respuesta de alertaSi avisa; las demás no', () => {
    expect(calificarAsistencia(FORMULARIO, { ...BIEN, claro: 'Parcialmente' }).alertas).toEqual(['¿Quedó claro?: Parcialmente']);
  });

  it('solo un formulario bloqueante sin aprobar no cuenta como asistencia', () => {
    const reprobado = { puntaje: 0, aprobado: false, alertas: [], bloqueada: false };
    expect(asistenciaValida(FORMULARIO, reprobado)).toBe(false);
    expect(asistenciaValida({ calificacion: { notaMinima: 80, bloqueante: false } }, reprobado)).toBe(true);
    expect(asistenciaValida(SIN_NOTA, { puntaje: null, aprobado: null, alertas: [], bloqueada: false })).toBe(true);
  });
});

describe('bloqueaSi', () => {
  const conBloqueo = FormularioAsistencia.parse({
    ...ENTRADA,
    calificacion: null,
    campos: ENTRADA.campos.map((c) => (c.id === 'claro' ? { ...c, alertaSi: [], bloqueaSi: ['No'] } : c)),
  });

  it('deja el módulo pendiente con cualquier calificación, y solo con esa respuesta', () => {
    const no = calificarAsistencia(conBloqueo, { ...BIEN, claro: 'No' });
    expect(no).toMatchObject({ bloqueada: true, alertas: [] });
    expect(asistenciaValida(conBloqueo, no)).toBe(false);
    const aprobada = { ...conBloqueo, calificacion: { notaMinima: 80, bloqueante: true } };
    expect(asistenciaValida(aprobada, calificarAsistencia(aprobada, { ...BIEN, claro: 'No' }))).toBe(false);
    expect(asistenciaValida(conBloqueo, calificarAsistencia(conBloqueo, { ...BIEN, claro: 'Parcialmente' }))).toBe(true);
  });

  it('debe estar en las opciones y no llega al portal', () => {
    const campos = ENTRADA.campos.map((c) => (c.id === 'claro' ? { ...c, bloqueaSi: ['Nunca'] } : c));
    const r = leerFormularioAsistencia({ ...ENTRADA, campos });
    expect(r.ok ? [] : r.errores).toEqual(['campo 6, bloqueaSi: «Nunca» no está en las opciones']);
    expect(JSON.stringify(aFormularioPublico(conBloqueo))).not.toContain('bloqueaSi');
  });
});

describe('barajarOpciones', () => {
  const opciones = ['Uno', 'Dos', 'Tres', 'Cuatro'];
  const f = FormularioAsistencia.parse({
    titulo: 'T',
    campos: [
      { id: 'a', etiqueta: 'A', tipo: 'opcion_unica', opciones, correcta: 'Uno' },
      { id: 'b', etiqueta: 'B', tipo: 'opcion_unica', opciones },
      { id: 'c', etiqueta: 'C', tipo: 'si_no', opciones: ['Sí', 'No'] },
    ],
    calificacion: null,
  });
  const de = (persona: string, campo = 0) => {
    const c = barajarOpciones(f, persona).campos[campo];
    return c && 'opciones' in c ? c.opciones : [];
  };

  it('es estable para la misma persona y conserva las mismas opciones', () => {
    expect(de('persona-1')).toEqual(de('persona-1'));
    expect([...de('persona-1')].sort()).toEqual([...opciones].sort());
  });

  it('la correcta cae en todas las posiciones según la persona', () => {
    const veces = [0, 0, 0, 0];
    for (let i = 0; i < 400; i++) {
      const pos = de(`persona-${i}`).indexOf('Uno');
      veces[pos] = (veces[pos] ?? 0) + 1;
    }
    for (const n of veces) expect(n).toBeGreaterThan(60);
  });

  it('solo baraja las preguntas calificadas', () => {
    expect(de('persona-1', 1)).toEqual(opciones);
    expect(de('persona-1', 2)).toEqual(['Sí', 'No']);
  });
});

describe('FormularioAsistencia', () => {
  const errores = (cambios: object) => {
    const r = leerFormularioAsistencia({ ...ENTRADA, ...cambios });
    return r.ok ? [] : r.errores;
  };

  it('pone los valores por defecto', () => {
    expect(FORMULARIO.campos[0]).toMatchObject({ obligatorio: true });
  });

  it('ids repetidos', () => {
    expect(errores({ campos: [...ENTRADA.campos, ENTRADA.campos[0]] })).toEqual(['campo 9, id: el id «nombre» está repetido']);
  });

  it('con calificación exige una pregunta con correcta que sume puntos', () => {
    const sinCorrecta = ENTRADA.campos.filter((c) => c.tipo !== 'opcion_unica');
    expect(errores({ campos: sinCorrecta })).toEqual(['calificacion: necesita al menos una pregunta con «correcta» y puntos']);
    expect(errores({ campos: ENTRADA.campos.map((c) => (c.tipo === 'opcion_unica' ? { ...c, puntos: 0 } : c)) })).toHaveLength(1);
    expect(errores({ campos: sinCorrecta, calificacion: null })).toEqual([]);
  });

  it('la correcta y las alertas deben estar en las opciones', () => {
    const campos = ENTRADA.campos.map((c) => {
      if (c.id === 'p1') return { ...c, correcta: 'Correr' };
      return c.id === 'claro' ? { ...c, opciones: ['Sí', 'No'] } : c;
    });
    expect(errores({ campos })).toEqual([
      'campo 4, correcta: «Correr» no está en las opciones',
      'campo 6, alertaSi: «Parcialmente» no está en las opciones',
    ]);
  });

  it('lista todos los errores de forma, en español', () => {
    const lista = errores({ titulo: undefined, campos: [{ id: 'Con Espacios', etiqueta: 'x', tipo: 'fecha' }] });
    expect(lista.length).toBeGreaterThanOrEqual(2);
    expect(lista.join(' ')).not.toMatch(/Invalid|expected/);
    expect(lista).toContain('campo 1, id: usa solo minúsculas, números y guion bajo');
  });
});

describe('textos, claves y validación de las respuestas', () => {
  it('interpolarProyecto reemplaza todas las veces y no interpreta $', () => {
    expect(interpolarProyecto('{proyecto} y {proyecto}', 'Cobrasco')).toBe('Cobrasco y Cobrasco');
    expect(interpolarProyecto('En {proyecto}', '$& Norte')).toBe('En $& Norte');
    expect(interpolarProyecto('Sin variable', 'Cobrasco')).toBe('Sin variable');
  });

  it('interpola etiquetas, textos y opciones con su correcta', () => {
    const f = FormularioAsistencia.parse({
      titulo: '{proyecto}',
      campos: [{ id: 'p', etiqueta: 'x', tipo: 'opcion_unica', opciones: ['{proyecto}', 'Otro'], correcta: '{proyecto}' }],
      calificacion: { notaMinima: 100, bloqueante: false },
    });
    expect(calificarAsistencia(interpolarFormulario(f, 'Cobrasco'), { p: 'Cobrasco' }).aprobado).toBe(true);
  });

  it('el formulario público no lleva claves', () => {
    expect(JSON.stringify(aFormularioPublico(FORMULARIO))).not.toMatch(/correcta|puntos|alertaSi/);
  });

  it('marca cada campo que no cumple', () => {
    expect(erroresDeAsistencia(FORMULARIO, BIEN)).toEqual({});
    expect(Object.keys(erroresDeAsistencia(FORMULARIO, {}))).toEqual(['fecha', 'p1', 'p2', 'claro', 'epp', 'acepto']);
    const malas = { ...BIEN, fecha: '2026-02-30', p1: 'Inventada', epp: ['Casco'], acepto: false };
    expect(Object.keys(erroresDeAsistencia(FORMULARIO, malas))).toEqual(['fecha', 'p1', 'epp', 'acepto']);
  });

  it('ignora lo que no pide el formulario y los precargados', () => {
    expect(soloRespuestasDelFormulario(FORMULARIO, { ...BIEN, nombre: 'Otra persona', extra: 'x' })).toEqual(BIEN);
  });

  it('solo faltan los datos que el formulario pide', () => {
    expect(precargadosFaltantes(FORMULARIO, { empresa: ' ', cargo: null, correo: null })).toEqual(['empresa']);
    expect(precargadosFaltantes(FORMULARIO, { empresa: 'Kluane', cargo: null, correo: null })).toEqual([]);
  });

  it('payloads: empresa del catálogo u otra, correo en minúsculas y rango en orden', () => {
    expect(SeleccionEmpresa.safeParse({ otro: ' A ' }).success).toBe(false);
    expect(SeleccionEmpresa.parse({ otro: ' Acme ' })).toEqual({ otro: 'Acme' });
    expect(SeleccionEmpresa.safeParse({ empresaOrigenId: 'x' }).success).toBe(false);
    expect(PreregistroPayload.parse({ correo: ' Ana@Correo.CO ' })).toEqual({ correo: 'ana@correo.co' });
    expect(RangoAsistencias.safeParse({ desde: '2026-12-02', hasta: '2026-12-01' }).success).toBe(false);
  });
});
