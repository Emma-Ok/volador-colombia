import {
  EsquemaFormatoSchema,
  NO_RESPONDE,
  aniosCumplidos,
  calcularCampos,
  calcularImc,
  camposConValor,
  clasificacionOms,
  imcRedondeado,
  validarCampo,
  type CampoFormato,
  type EsquemaFormato,
  type SesionTrabajador,
} from '@volador/shared';
import { strFromU8, unzipSync } from 'fflate';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLANTILLA_SST011_XLSX_BASE64 } from '../src/assets/plantillaSst011.ts';
import { AppError } from '../src/dominio/errores.ts';
import type { AdminSesionActiva } from '../src/puertos/admin.ts';
import type { FormatoDefinicion, PerfilLaboral } from '../src/puertos/formatos.ts';
import type { ProgramaEmpresa } from '../src/puertos/programa.ts';
import { PERFIL_LABORAL_VACIO } from '../src/puertos/formatos.ts';
import { prepararImportacion } from '../src/dominio/admin.ts';
import { calcularPrellenado, dividirNombre, prepararDatos } from '../src/dominio/formatos.ts';
import { createServices } from '../src/aplicacion/index.ts';
import { generarMatrizXlsx } from '../src/aplicacion/matrizSociodemografica.ts';
import {
  ACT,
  ADMIN,
  CODIGO,
  CONFIG_PRUEBAS,
  CURSO,
  CURSO_POLITICAS,
  EMPRESA,
  OTRO_TRABAJADOR,
  PREGUNTAS,
  PROGRAMA,
  TRABAJADOR,
  crearRepositoriosEnMemoria,
  relojEn,
  esErr,
  valor,
  desenvolver,
} from './fakes.ts';

// ── Fuentes: la migración 0011 (esquemas reales) y la plantilla oficial incrustada ──────────────────────────

const MIGRACION = readFileSync(new URL('../../supabase/migrations/0011_encuesta_sociodemografica.sql', import.meta.url), 'utf8');

function esquemaDeMigracion(etiqueta: string): EsquemaFormato {
  const json = new RegExp(`\\$${etiqueta}\\$([\\s\\S]*?)\\$${etiqueta}\\$`).exec(MIGRACION)?.[1];
  if (!json) throw new Error(`sin $${etiqueta}$ en la migración`);
  return EsquemaFormatoSchema.parse(JSON.parse(json));
}

const ENCUESTA = esquemaDeMigracion('sst011');
const SALUD = esquemaDeMigracion('sst057');
const PLANTILLA = new Uint8Array(Buffer.from(PLANTILLA_SST011_XLSX_BASE64, 'base64'));

const desescapar = (v: string) =>
  v
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

/** Libro .xlsx → hojas y textos compartidos, con lectores de celdas por fila. */
function libro(bytes: Uint8Array) {
  const archivos = unzipSync(bytes);
  const texto = (ruta: string) => strFromU8(archivos[ruta] ?? new Uint8Array());
  const compartidos = [...texto('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    desescapar([...(m[1] ?? '').matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1] ?? '').join('')),
  );
  /** Celdas de una fila (columna → texto o número como texto), en el orden del XML. */
  function fila(hoja: string, numero: number): [string, string][] {
    const xml = new RegExp(`<row r="${numero}"[^>]*?(?:/>|>([\\s\\S]*?)</row>)`).exec(texto(hoja))?.[1] ?? '';
    const celdas: [string, string][] = [];
    for (const m of xml.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const [, col = '', atributos = '', cuerpo = ''] = m;
      const v = /<v>([\s\S]*?)<\/v>/.exec(cuerpo)?.[1];
      const t = /<t[^>]*>([\s\S]*?)<\/t>/.exec(cuerpo)?.[1];
      if (/t="s"/.test(atributos) && v !== undefined) celdas.push([col, compartidos[Number(v)] ?? '']);
      else if (t !== undefined) celdas.push([col, desescapar(t)]);
      else if (v !== undefined) celdas.push([col, v]);
    }
    return celdas;
  }
  return { archivos, texto, fila };
}

const PLANTILLA_LIBRO = libro(PLANTILLA);
const HOJA = 'xl/worksheets/sheet1.xml';
const LISTA = 'xl/worksheets/sheet2.xml';

/** Opciones de la hoja «Lista»: columna → valores desde la fila 2. */
function columnaLista(letra: string): string[] {
  const valores: string[] = [];
  for (let r = 2; ; r++) {
    const celda = PLANTILLA_LIBRO.fila(LISTA, r).find(([c]) => c === letra);
    if (!celda) return valores;
    valores.push(celda[1]);
  }
}

/** Lista inline de Excel ("a,b (c, d),e") → opciones (las comas dentro de paréntesis no separan). */
function listaInline(formula: string): string[] {
  const partes: string[] = [];
  let actual = '';
  let profundidad = 0;
  for (const ch of formula.replace(/^"|"$/g, '')) {
    if (ch === '(') profundidad++;
    if (ch === ')') profundidad--;
    if (ch === ',' && profundidad === 0) {
      partes.push(actual);
      actual = '';
    } else actual += ch;
  }
  return [...partes, actual];
}

/** Validación de lista que aplica a la celda `<col>6` de la plantilla. */
function validacionFila6(col: string): { lista: string } | { inline: string[] } | null {
  const xml = PLANTILLA_LIBRO.texto(HOJA);
  const cubre = (sqref: string) =>
    sqref.split(/\s+/).some((rango) => {
      const [ini = '', fin = ini] = rango.split(':');
      const a = /^([A-Z]+)(\d+)$/.exec(ini);
      const b = /^([A-Z]+)(\d+)$/.exec(fin);
      return !!a && !!b && a[1] === col && b[1] === col && Number(a[2]) <= 6 && Number(b[2]) >= 6;
    });
  for (const m of xml.matchAll(/<x14:dataValidation [^>]*>[\s\S]*?<xm:f>([^<]*)<\/xm:f>[\s\S]*?<xm:sqref>([^<]*)<\/xm:sqref>/g)) {
    if (cubre(m[2] ?? '')) return { lista: /^Lista!\$([A-Z]+)\$/.exec(m[1] ?? '')?.[1] ?? '' };
  }
  for (const m of xml.matchAll(/<dataValidation [^>]*type="list"[^>]*sqref="([^"]*)"[^>]*>\s*<formula1>([^<]*)<\/formula1>/g)) {
    if (cubre(m[1] ?? '')) return { inline: listaInline(desescapar(m[2] ?? '')) };
  }
  return null;
}

const ENCABEZADO = PLANTILLA_LIBRO.fila(HOJA, 5);
const campos = camposConValor(ENCUESTA);
const campo = (id: string): CampoFormato => {
  const c = campos.find((x) => x.id === id);
  if (!c) throw new Error(`sin campo ${id}`);
  return c;
};

// ── Escenario de servicio ────────────────────────────────────────────────────────────────────────────────────

const T = '2026-12-06T21:30:00.000Z'; // 16:30 del 6 de diciembre en Colombia
const HOY = '2026-12-06';
const F_SALUD = 'f0000000-0000-4000-8000-000000000057';
const F_ENCUESTA = 'f0000000-0000-4000-8000-000000000011';

const definicion = (id: string, codigo: string, esquema: EsquemaFormato): FormatoDefinicion => ({
  id,
  empresaId: EMPRESA.id,
  codigo,
  titulo: codigo === 'SST-FOR-011' ? 'Encuesta de perfil sociodemográfico' : 'Reporte de condiciones de salud',
  proceso: 'SG-SST',
  version: '4',
  fechaVersion: '29-09-2025',
  esquema,
});

/** formato1 → SST-FOR-057 y formato2 → la encuesta (SST-FOR-011), con los esquemas reales. */
const PROGRAMA_ENCUESTA: ProgramaEmpresa = {
  ...PROGRAMA,
  secciones: PROGRAMA.secciones.map((s) => ({
    ...s,
    actividades: s.actividades.map((a) => (a.tipo === 'formato' ? { ...a, formatoId: a.id === ACT.formato1 ? F_SALUD : F_ENCUESTA } : a)),
  })),
};

const sesionDe = (t: { id: string; empresaId: string; nombre: string }): SesionTrabajador => ({
  trabajadorId: t.id,
  empresaId: t.empresaId,
  nombre: t.nombre,
  audiencia: 'trabajador',
});

const adminDe = (rol: 'sst' | 'consulta'): AdminSesionActiva => ({
  adminId: ADMIN.id,
  email: ADMIN.email,
  nombre: ADMIN.nombre,
  empresaId: EMPRESA.id,
  empresaNombre: EMPRESA.nombre,
  codigoEmpresa: CODIGO,
  rol,
});

function montar() {
  const reloj = relojEn(T);
  const memoria = crearRepositoriosEnMemoria(reloj.ahora, [CURSO, CURSO_POLITICAS], PREGUNTAS, PROGRAMA_ENCUESTA);
  memoria.formatos.push(definicion(F_SALUD, 'SST-FOR-057', SALUD), definicion(F_ENCUESTA, 'SST-FOR-011', ENCUESTA));
  const services = createServices(memoria.repos, { ...CONFIG_PRUEBAS, ahora: reloj.ahora });
  return { memoria, services };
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

/** Respuestas completas de la encuesta (lo bloqueado lo pone el servidor). */
const RESPUESTAS = {
  tipo_documento: { valor: 'Cedula ciudadanía' },
  nombres: 'Andrés Felipe',
  apellidos: 'Castañeda',
  celular: '3001234567',
  fecha_nacimiento: '1990-12-07',
  edad: 99, // lo calcula el servidor: se ignora
  nacionalidad: 'Colombiana',
  genero: { valor: 'Masculino' },
  orientacion_sexual: NO_RESPONDE,
  estado_civil: { valor: 'Unión libre' },
  ciudad_vivienda: 'Quibdó',
  barrio: 'Centro',
  direccion: 'Cra 1 # 2-3',
  estrato: { valor: '2' },
  tipo_vivienda: { valor: 'Casa' },
  caracteristicas_vivienda: { valor: 'Familiar ' },
  energia: { valor: 'Sí' },
  alcantarillado: { valor: 'No' },
  acueducto: { valor: 'Sí' },
  gas: { valor: 'No' },
  residuos: { valor: 'Sí' },
  computador: { valor: 'No' },
  internet: { valor: 'Sí' },
  personas_vive: 3,
  cabeza_familia: { valor: 'Sí' },
  composicion_familia: { valor: 'Otro (especificar)', cual: 'Vive con la abuela' },
  personas_a_cargo: 2,
  numero_hijos: 2,
  hijos_fechas: ['2015-03-01', '2019-08-20'],
  contacto_emergencia: 'Marta Ruiz 3109876543',
  escolaridad: { valor: 'Técnico' },
  pertenencia_etnica: { valor: 'Afrocolombiano' },
  rh: { valor: 'O+' },
  peso: '70,5',
  talla: '1,75',
  eps: 'Nueva EPS',
  seguro_medico: { valor: 'no' },
  fondo_pensiones: 'Colpensiones',
  relacion_laboral: { valor: 'Contratista Volador ' },
  forma_vinculacion: { valor: 'Por obra o labor' },
  fecha_ingreso: '2024-06-10',
  sede: 'Quibdó',
  area: 'Operaciones',
  fecha_inicio_cargo: '2020-01-15',
  transporte: { valor: 'Moto' },
  ingresos: { valor: 'Entre 1 a 3 S.M.L.' },
  talla_camisa: 'M',
  talla_pantalon: '32',
  talla_calzado: '40',
  licencia_conduccion: { valor: 'Sí – A2' },
  alcohol: { valor: 'Diario' },
  fumador: { valor: 'No' },
  deporte: { valor: 'Sí' },
  que_deporte: 'Fútbol',
  tiempo_libre: { valor: 'Recreación y deporte' },
};

// ── Pruebas ──────────────────────────────────────────────────────────────────────────────────────────────────

describe('encuesta sociodemográfica: cálculos', () => {
  it('edad y antigüedad: años cumplidos a la fecha (Colombia)', () => {
    expect(aniosCumplidos('1990-12-07', HOY)).toBe(35); // cumple mañana
    expect(aniosCumplidos('1990-12-06', HOY)).toBe(36); // cumple hoy
    expect(aniosCumplidos('2000-02-29', '2026-02-28')).toBe(25);
    expect(aniosCumplidos('2026-06-10', HOY)).toBe(0); // menos de un año
    expect(aniosCumplidos('2027-01-01', HOY)).toBeNull(); // fecha futura
    expect(aniosCumplidos('no-es-fecha', HOY)).toBeNull();
  });

  it('IMC con fórmula (2 decimales), redondeado (1 decimal) y clasificación OMS', () => {
    expect(calcularImc(70.5, 1.75)).toBe(23.02);
    expect(imcRedondeado(23.02)).toBe(23);
    expect(calcularImc(0, 1.7)).toBeNull();
    expect(calcularImc(Number.NaN, 1.7)).toBeNull();
    expect(calcularImc(70, Number.NaN)).toBeNull();
    // Clasifica con el redondeado, como la matriz (formato condicional sobre la columna S).
    expect(clasificacionOms(18.44)).toBe('Bajo peso');
    expect(clasificacionOms(18.46)).toBe('Normal');
    expect(clasificacionOms(24.94)).toBe('Normal');
    expect(clasificacionOms(24.96)).toBe('Sobrepeso');
    expect(clasificacionOms(29.9)).toBe('Sobrepeso');
    expect(clasificacionOms(30)).toBe('Obesidad');
  });

  it('calcula los campos del esquema y no calcula con "Prefiero no responder"', () => {
    const datos = {
      fecha_nacimiento: '1990-12-07',
      peso: 70.5,
      talla: 1.75,
      fecha_ingreso: '2024-06-10',
      fecha_inicio_cargo: '2020-01-15',
    };
    expect(calcularCampos(ENCUESTA, datos, HOY)).toEqual({
      edad: 35,
      imc: 23.02,
      imc_redondeado: 23,
      clasificacion_oms: 'Normal',
      antiguedad_empresa: 2,
      antiguedad_cargo: 6,
    });
    const sinPeso = calcularCampos(ENCUESTA, { ...datos, peso: NO_RESPONDE }, HOY);
    expect(sinPeso).not.toHaveProperty('imc');
    expect(sinPeso).not.toHaveProperty('clasificacion_oms');
    expect(sinPeso['edad']).toBe(35);
  });

  it('el servidor reescribe los calculados (lo que mande el navegador no cuenta) y acepta coma decimal', () => {
    const perfil = {
      ...PERFIL_LABORAL_VACIO,
      nombre: TRABAJADOR.nombre,
      cedula: TRABAJADOR.cedula,
      empresa: 'V',
      cargo: TRABAJADOR.cargo,
      hoy: HOY,
    };
    const datos = desenvolver(prepararDatos(ENCUESTA, RESPUESTAS, calcularPrellenado(ENCUESTA, perfil), HOY));
    expect(datos['edad']).toBe(35);
    expect(datos['peso']).toBe(70.5);
    expect(datos['talla']).toBe(1.75);
    expect(datos['imc']).toBe(23.02);
    expect(datos['antiguedad_cargo']).toBe(6);
    expect(validarCampo(campo('talla'), '1,755').error).toBe('invalido'); // máx. 2 decimales
    expect(validarCampo(campo('personas_vive'), 2.5).error).toBe('invalido'); // entero
  });
});

describe('encuesta sociodemográfica: esquema fiel a la plantilla SST-FOR-011', () => {
  it('siete pasos, sin firma y con el aviso de protección de datos de la plantilla', () => {
    expect(ENCUESTA.secciones.map((s) => s.titulo)).toEqual([
      'Datos personales',
      'Vivienda y servicios',
      'Familia',
      'Educación y población',
      'Salud y afiliaciones',
      'Trabajo',
      'Hábitos y tiempo libre',
    ]);
    expect(ENCUESTA.firma).toBeUndefined();
    const aviso = ENCUESTA.secciones[0]?.campos.find((c) => c.tipo === 'texto_legal');
    expect(aviso?.texto).toBe(PLANTILLA_LIBRO.fila(HOJA, 4).find(([c]) => c === 'F')?.[1]);
  });

  it('cada columna de la hoja PerfilSociodemografico tiene su campo (salvo «Estado en la empresa»), sin repetir', () => {
    expect(ENCABEZADO).toHaveLength(71);
    expect(ENCABEZADO[0]).toEqual(['A', 'Estado en la empresa']);
    const cubiertas = campos.flatMap((c) => {
      if (!c.columna) return [];
      if (c.tipo !== 'fechas') return [c.columna];
      const inicio = ENCABEZADO.findIndex(([col]) => col === c.columna);
      return ENCABEZADO.slice(inicio, inicio + (c.max ?? 5)).map(([col]) => col);
    });
    expect(new Set(cubiertas).size).toBe(cubiertas.length);
    expect([...cubiertas, 'A'].sort()).toEqual(ENCABEZADO.map(([col]) => col).sort());
    // Los hijos: las cinco columnas «Fecha de nacimiento hijo 1…5».
    const inicio = ENCABEZADO.findIndex(([col]) => col === campo('hijos_fechas').columna);
    expect(ENCABEZADO.slice(inicio, inicio + 5).map(([, t]) => t)).toEqual([1, 2, 3, 4, 5].map((n) => `Fecha de nacimiento hijo ${n}`));
  });

  it('las opciones de cada lista son EXACTAMENTE las de la hoja «Lista» (o la lista de la validación)', () => {
    let revisadas = 0;
    for (const [col] of ENCABEZADO) {
      const validacion = validacionFila6(col);
      if (!validacion || col === 'A') continue; // A: estado en la empresa (lo maneja el responsable)
      const c = campos.find((x) => x.columna === col);
      expect(c?.tipo, `columna ${col}`).toBe('seleccion');
      const esperadas = 'lista' in validacion ? columnaLista(validacion.lista) : validacion.inline;
      expect(
        c?.opciones?.map((o) => o.valor),
        `columna ${col}`,
      ).toEqual(esperadas);
      revisadas++;
    }
    expect(revisadas).toBe(30);
  });

  it('datos sensibles: opcionales, con "Prefiero no responder"; los hijos son una lista de hasta 5', () => {
    const sensibles = campos.filter((c) => c.sensible).map((c) => c.id);
    expect(sensibles).toEqual(
      expect.arrayContaining([
        'orientacion_sexual',
        'pertenencia_etnica',
        'poblaciones_especiales',
        'ingresos',
        'personas_discapacidad',
        'rh',
        'peso',
        'talla',
      ]),
    );
    for (const id of sensibles) {
      expect(campo(id).obligatorio).toBe(false);
      expect(validarCampo(campo(id), NO_RESPONDE)).toEqual({ valor: NO_RESPONDE });
    }
    const hijos = campo('hijos_fechas');
    expect(validarCampo(hijos, ['2015-03-01', '', '2019-08-20'])).toEqual({ valor: ['2015-03-01', '2019-08-20'] });
    expect(validarCampo(hijos, Array(6).fill('2015-03-01')).error).toBe('fuera_de_rango');
    expect(validarCampo(hijos, ['2015-02-30']).error).toBe('invalido');
  });
});

describe('encuesta sociodemográfica: prellenado desde el perfil y cruzado con el SST-FOR-057', () => {
  it('el perfil prellena y bloquea; nombres y apellidos solo si la división es segura', () => {
    expect(dividirNombre('Laura Peña')).toEqual({ nombres: 'Laura', apellidos: 'Peña', seguro: true });
    expect(dividirNombre('Ana María Pérez Gómez')).toEqual({ nombres: 'Ana María', apellidos: 'Pérez Gómez', seguro: true });
    expect(dividirNombre('Andrés Felipe Castañeda')?.seguro).toBe(false);

    const laboral: PerfilLaboral = {
      modalidad: null,
      tipoDocumento: 'Cedula ciudadanía',
      area: 'Operaciones',
      sede: 'Quibdó',
      fechaIngreso: '2024-06-10',
      relacionLaboral: 'Contratista Volador ',
      formaVinculacion: 'Indefinido',
    };
    const p = calcularPrellenado(ENCUESTA, {
      ...laboral,
      nombre: 'Ana María Pérez Gómez',
      cedula: '123',
      empresa: 'V',
      cargo: 'Soldador',
      hoy: HOY,
    });
    expect([...p.bloqueados].sort()).toEqual(
      [
        'apellidos',
        'area',
        'cargo',
        'documento',
        'fecha_ingreso',
        'forma_vinculacion',
        'nombres',
        'relacion_laboral',
        'sede',
        'tipo_documento',
      ].sort(),
    );
    expect(p.valores['tipo_documento']).toEqual({ valor: 'Cedula ciudadanía' });
    expect(p.valores['relacion_laboral']).toEqual({ valor: 'Contratista Volador ' });
    // Un dato del perfil que no es opción de la lista no se prellena (el trabajador elige).
    const raro = calcularPrellenado(ENCUESTA, {
      ...laboral,
      formaVinculacion: 'Temporal',
      nombre: 'X Y',
      cedula: '1',
      empresa: 'V',
      cargo: null,
      hoy: HOY,
    });
    expect(raro.valores).not.toHaveProperty('forma_vinculacion');
  });

  it('la importación CSV carga el perfil laboral (columnas opcionales) y la encuesta lo bloquea', async () => {
    const csv = [
      'cedula;nombre;cargo;tipo;Tipo de documento;Área;Sede;Fecha de ingreso;Relación laboral;Forma de vinculación',
      `${OTRO_TRABAJADOR.cedula};${OTRO_TRABAJADOR.nombre};Auxiliar de obra;Trabajador;Cedula ciudadanía;Obra civil;Quibdó;10/06/2024;Contratista Volador ;Por obra o labor`,
      '7654321;Luis Mora;;Contratista;;;;31/02/2024;;',
    ].join('\n');
    const { validas, errores } = desenvolver(prepararImportacion(csv));
    expect(errores).toEqual([{ fila: 3, cedula: '7654321', mensaje: 'Fecha de ingreso inválida (usa aaaa-mm-dd o dd/mm/aaaa).' }]);
    expect(validas[0]?.perfil).toEqual({
      tipoDocumento: 'Cedula ciudadanía',
      area: 'Obra civil',
      sede: 'Quibdó',
      fechaIngreso: '2024-06-10',
      relacionLaboral: 'Contratista Volador',
      formaVinculacion: 'Por obra o labor',
    });

    const { memoria, services } = montar();
    await valor(services.admin.importar(adminDe('sst'), csv));
    expect(memoria.perfiles.get(OTRO_TRABAJADOR.id)?.sede).toBe('Quibdó');
    const formato = await services.formatos.obtener(sesionDe(OTRO_TRABAJADOR), ACT.formato2);
    expect(formato.bloqueados).toEqual(
      expect.arrayContaining(['tipo_documento', 'area', 'sede', 'fecha_ingreso', 'relacion_laboral', 'forma_vinculacion']),
    );
    // "Contratista Volador" (sin el espacio final de la lista) se reconoce como la opción de la plantilla.
    expect(formato.prellenado['relacion_laboral']).toEqual({ valor: 'Contratista Volador ' });
  });

  it('lo respondido en el SST-FOR-057 se propone en la encuesta (editable) y viceversa', async () => {
    const { memoria, services } = montar();
    const sesion = sesionDe(TRABAJADOR);
    memoria.formatosRespuestas.push({
      id: 'r-057',
      trabajadorId: OTRO_TRABAJADOR.id,
      formatoId: F_SALUD,
      datos: {
        rh: 'o+',
        eps: 'Sura',
        emergencia: 'Pedro 300',
        fuma: 'si',
        alcohol: 'si',
        actividad_fisica: 'no',
        modalidad: { valor: 'en_mision' },
      },
      firmaPath: 'x.png',
      firmaTipo: 'trazo',
      pdfPath: 'x.pdf',
      enviadoAt: T,
      hashSha256: 'h',
    });
    const otro = await services.formatos.obtener(sesionDe(OTRO_TRABAJADOR), ACT.formato2);
    expect(otro.prellenado).toMatchObject({
      rh: { valor: 'O+' },
      eps: 'Sura',
      contacto_emergencia: 'Pedro 300',
      fumador: { valor: 'Sí' },
      deporte: { valor: 'No' },
      relacion_laboral: { valor: 'En Misión (A Tiempo)' },
    });
    // "Sí" (más de una vez por semana) no dice la frecuencia: no se inventa.
    expect(otro.prellenado).not.toHaveProperty('alcohol');
    for (const id of ['rh', 'eps', 'contacto_emergencia', 'fumador', 'deporte', 'relacion_laboral'])
      expect(otro.bloqueados).not.toContain(id);

    // Al revés: envía la encuesta (sin firma) y el 057 la toma.
    const enviado = await valor(
      services.formatos.enviar(sesion, ACT.formato2, { datos: RESPUESTAS, firma: null }, { ip: '190.1.2.3', userAgent: null }),
    );
    expect(enviado.hash).toMatch(/^[0-9a-f]{64}$/);
    const salud = await services.formatos.obtener(sesion, ACT.formato1);
    expect(salud.prellenado).toMatchObject({
      rh: 'O+',
      eps: 'Nueva EPS',
      emergencia: 'Marta Ruiz 3109876543',
      fuma: 'no',
      alcohol: 'si',
      actividad_fisica: 'si',
    });
    for (const id of ['rh', 'eps', 'emergencia', 'fuma', 'alcohol', 'actividad_fisica']) expect(salud.bloqueados).not.toContain(id);
  });

  it('envío sin firma: no guarda PNG, guarda el perfil laboral que faltaba y la actividad queda completa', async () => {
    const { memoria, services } = montar();
    const sesion = sesionDe(TRABAJADOR);
    await valor(services.formatos.enviar(sesion, ACT.formato2, { datos: RESPUESTAS, firma: null }, { ip: '190.1.2.3', userAgent: null }));
    const guardada = memoria.formatosRespuestas.find((r) => r.formatoId === F_ENCUESTA);
    expect(guardada?.firmaPath).toBeNull();
    expect([...memoria.archivosFormatos.values()].map((a) => a.tipo)).toEqual(['application/pdf']);
    expect(guardada?.datos['edad']).toBe(35);
    expect(guardada?.datos['documento']).toBe(TRABAJADOR.cedula);
    expect(memoria.perfiles.get(TRABAJADOR.id)).toEqual({
      modalidad: null,
      tipoDocumento: 'Cedula ciudadanía',
      area: 'Operaciones',
      sede: 'Quibdó',
      fechaIngreso: '2024-06-10',
      relacionLaboral: 'Contratista Volador ',
      formaVinculacion: 'Por obra o labor',
    });
    const programa = await services.programa.obtener(sesion);
    expect(programa.estados.find((e) => e.actividadId === ACT.formato2)?.estado).toBe('completada');
    // El 057 sigue exigiendo su firma.
    expect(
      await codigoDeError(services.formatos.enviar(sesion, ACT.formato1, { datos: {}, firma: null }, { ip: '1.1.1.1', userAgent: null })),
    ).toMatch(/^400 (formato_invalido|firma_invalida)$/);
  });
});

describe('matriz sociodemográfica (.xlsx)', () => {
  it('misma plantilla: encabezado, columnas en el orden exacto, hoja Lista y validaciones intactas; una fila por trabajador', async () => {
    const { memoria, services } = montar();
    await valor(
      services.formatos.enviar(
        sesionDe(TRABAJADOR),
        ACT.formato2,
        { datos: RESPUESTAS, firma: null },
        { ip: '190.1.2.3', userAgent: null },
      ),
    );
    const { contenido, nombreArchivo } = await services.admin.matrizSociodemografica(adminDe('sst'));
    expect(nombreArchivo).toMatch(/^SST-FOR-011-matriz-sociodemografica-[a-z0-9]+-2026-12-06\.xlsx$/);

    const salida = libro(contenido);
    for (const r of [1, 2, 3, 4, 5]) expect(salida.fila(HOJA, r)).toEqual(PLANTILLA_LIBRO.fila(HOJA, r));
    expect(salida.fila(HOJA, 5).map(([col]) => col)).toEqual(ENCABEZADO.map(([col]) => col));
    expect(salida.fila(HOJA, 1).find(([c]) => c === 'BS')?.[1]).toBe('SST-FOR-011');
    expect(Buffer.from(salida.archivos[LISTA] ?? []).equals(Buffer.from(PLANTILLA_LIBRO.archivos[LISTA] ?? []))).toBe(true);
    const validaciones = (x: string) => x.slice(x.indexOf('</sheetData>'));
    expect(validaciones(salida.texto(HOJA))).toBe(validaciones(PLANTILLA_LIBRO.texto(HOJA)));
    for (const ruta of Object.keys(PLANTILLA_LIBRO.archivos)) expect(salida.archivos[ruta], ruta).toBeDefined();

    // Fila 6: Andrés (respondió); fila 7: Laura (no ha respondido: solo su perfil); fila 8: vacía.
    const andres = new Map(salida.fila(HOJA, 6));
    expect(andres.get('E')).toBe(TRABAJADOR.cedula);
    expect(andres.get('F')).toBe('Andrés Felipe');
    expect(andres.get('C')).toBe('Contratista Volador ');
    expect(andres.get('B')).toBe('45453'); // 2024-06-10 como fecha de Excel
    expect(andres.get('M')).toBe('33214'); // 1990-12-07
    expect(andres.get('N')).toBe('35');
    expect(andres.get('K')).toBe('Prefiero no responder');
    expect(andres.get('R')).toBe('23.02');
    expect(andres.get('S')).toBe('23');
    expect(andres.get('T')).toBe('Normal');
    expect([andres.get('AR'), andres.get('AS'), andres.get('AT')]).toEqual(['42064', '43697', undefined]);
    expect(andres.get('AO')).toBe('Otro (especificar): Vive con la abuela');
    expect(andres.get('BC')).toBe('No');
    expect(andres.get('BJ')).toBe('6');
    expect(andres.has('A')).toBe(false); // estado: lo diligencia el responsable
    expect(andres.has('AW')).toBe(false); // no respondido → vacío
    // Las celdas van en orden de columna y conservan el estilo de la plantilla.
    const columnas = salida.fila(HOJA, 6).map(([c]) => c);
    expect(columnas).toEqual([...columnas].sort((a, b) => a.length - b.length || a.localeCompare(b)));
    expect(salida.texto(HOJA)).toMatch(/<c r="M6" s="32"><v>33214<\/v><\/c>/);

    const laura = new Map(salida.fila(HOJA, 7));
    expect(laura.get('E')).toBe(OTRO_TRABAJADOR.cedula);
    expect(laura.get('BH')).toBe(OTRO_TRABAJADOR.cargo ?? undefined);
    expect(laura.has('M')).toBe(false);
    expect(salida.fila(HOJA, 8)).toEqual([]);

    const registro = memoria.auditoria.find((a) => a.accion === 'exportar_matriz_sociodemografica');
    expect(registro?.detalle).toEqual({ filas: 2, respondidas: 1 });
  });

  it('solo el rol SST la descarga (la negación queda en audit_log)', async () => {
    const { memoria, services } = montar();
    expect(await codigoDeError(services.admin.matrizSociodemografica(adminDe('consulta')))).toBe('403 datos_sensibles');
    expect(memoria.auditoria.at(-1)?.accion).toBe('matriz_denegada');
  });

  it('más trabajadores que filas con formato: las respuestas con $&, $$ o $` quedan tal cual y la hoja no se daña', () => {
    const PRIMERA = 6;
    const ultimaConFormato = Math.max(...[...PLANTILLA_LIBRO.texto(HOJA).matchAll(/<row r="(\d+)"/g)].map((m) => Number(m[1])));
    const conFormato = ultimaConFormato - PRIMERA + 1;
    const textos = ['Torre $& apto 2', 'Gana $$50', "Lote $' 4", 'Casa $` 9', 'Barrio $1 y $2'];
    // Los mismos textos en la primera fila (con formato) y en las que la plantilla no trae.
    const filas = Array.from({ length: conFormato + textos.length }, (_, i) => ({
      barrio: textos[i < conFormato ? i % textos.length : i - conFormato] ?? '',
    }));
    const salida = libro(generarMatrizXlsx(PLANTILLA, ENCUESTA, filas));
    const barrio = (fila: number) => new Map(salida.fila(HOJA, fila)).get('Y');
    for (const [i, esperado] of textos.entries()) {
      expect(barrio(PRIMERA + i)).toBe(esperado);
      expect(barrio(ultimaConFormato + 1 + i)).toBe(esperado);
    }
    const xml = salida.texto(HOJA);
    const ultima = ultimaConFormato + textos.length;
    expect(xml.match(/<\/sheetData>/g)).toHaveLength(1);
    expect(xml.match(/<row /g)).toHaveLength(ultima);
    expect(xml).toMatch(new RegExp(`<dimension ref="A1:[A-Z]+${ultima}"/>`));
    const despues = (x: string) => x.slice(x.indexOf('</sheetData>'));
    expect(despues(xml)).toBe(despues(PLANTILLA_LIBRO.texto(HOJA)));
  });

  it('textos peligrosos quedan como texto (inlineStr escapado), nunca como fórmula', async () => {
    const { services } = montar();
    await valor(
      services.formatos.enviar(
        sesionDe(TRABAJADOR),
        ACT.formato2,
        { datos: { ...RESPUESTAS, barrio: '=HYPERLINK("http://x")', direccion: 'a < b & c' }, firma: null },
        { ip: '190.1.2.3', userAgent: null },
      ),
    );
    const { contenido } = await services.admin.matrizSociodemografica(adminDe('sst'));
    const xml = libro(contenido).texto(HOJA);
    expect(xml).toContain('<c r="Y6" s="29" t="inlineStr"><is><t xml:space="preserve">=HYPERLINK(&quot;http://x&quot;)</t></is></c>');
    expect(xml).toContain('a &lt; b &amp; c');
    expect(xml).not.toContain('<f>');
  });
});
