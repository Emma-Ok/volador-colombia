import {
  NO_RESPONDE,
  calcularCampos,
  camposConValor,
  maxFechas,
  type CampoFormato,
  type DatosFormato,
  type EsquemaFormato,
  type ValorCampo,
  type ValorConCual,
} from '@volador/shared';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { TrabajadorConPerfil } from '../puertos/formatos.ts';
import { calcularPrellenado } from '../dominio/formatos.ts';

/**
 * Matriz de perfil sociodemográfico (SST-FOR-011) en .xlsx: se llenan las filas de la plantilla oficial (mismo
 * encabezado, código, versión, columnas, orden y listas de validación), una por trabajador. Solo cambia
 * `xl/worksheets/sheet1.xml`; el resto del libro (hoja «Lista», estilos, logo) se copia tal cual. Se escribe con
 * `inlineStr` (sin tocar sharedStrings): un texto que empiece por "=" queda como texto, nunca como fórmula.
 */

export const HOJA_MATRIZ = 'xl/worksheets/sheet1.xml';
/** El encabezado de la plantilla está en la fila 5. */
export const PRIMERA_FILA_DATOS = 6;
/** "Prefiero no responder" se escribe tal cual en la matriz. */
export const TEXTO_NO_RESPONDE = 'Prefiero no responder';

export function columnaANumero(columna: string): number {
  let n = 0;
  for (const letra of columna) n = n * 26 + ((letra.codePointAt(0) ?? 0) - 64);
  return n;
}

export function numeroAColumna(numero: number): string {
  let columna = '';
  for (let n = numero; n > 0; n = Math.floor((n - 1) / 26)) columna = String.fromCodePoint(65 + ((n - 1) % 26)) + columna;
  return columna;
}

/** Fecha `aaaa-mm-dd` → número de serie de Excel (días desde 1899-12-30). */
export function serialExcel(fecha: string): number {
  return Math.round((Date.parse(`${fecha}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000);
}

export type CeldaMatriz = { readonly tipo: 'numero'; readonly valor: number } | { readonly tipo: 'texto'; readonly valor: string };

const texto = (valor: string): CeldaMatriz => ({ tipo: 'texto', valor });
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const fechaOTexto = (v: string): CeldaMatriz => (FECHA.test(v) ? { tipo: 'numero', valor: serialExcel(v) } : texto(v));

function celdaDe(campo: CampoFormato, valor: ValorCampo): CeldaMatriz {
  if (typeof valor === 'number') return { tipo: 'numero', valor };
  if (typeof valor === 'string') {
    if (campo.tipo === 'fecha') return fechaOTexto(valor);
    if (campo.tipo === 'si_no') return texto(valor === 'si' ? 'Sí' : 'No');
    return texto(valor);
  }
  if (Array.isArray(valor)) return texto(valor.join(', '));
  const conCual = valor as ValorConCual;
  const siNo = conCual.valor === 'si' ? 'Sí' : 'No';
  const base = campo.tipo === 'si_no_cual' ? siNo : conCual.valor;
  return texto(conCual.cual ? `${base}: ${conCual.cual}` : base);
}

/** Celdas (columna → valor) de un trabajador. Lo no respondido no aparece (la celda queda vacía). */
export function celdasDeFila(esquema: EsquemaFormato, datos: Readonly<Record<string, ValorCampo>>): Map<string, CeldaMatriz> {
  const celdas = new Map<string, CeldaMatriz>();
  for (const campo of camposConValor(esquema)) {
    const valor = datos[campo.id];
    if (!campo.columna || valor === undefined) continue;
    if (valor === NO_RESPONDE) {
      celdas.set(campo.columna, texto(TEXTO_NO_RESPONDE));
      continue;
    }
    if (campo.tipo === 'fechas' && Array.isArray(valor)) {
      // Una columna por fecha (hijo 1 … hijo 5), consecutivas desde `columna`.
      const inicio = columnaANumero(campo.columna);
      valor.slice(0, maxFechas(campo)).forEach((f, i) => celdas.set(numeroAColumna(inicio + i), fechaOTexto(f)));
      continue;
    }
    celdas.set(campo.columna, celdaDe(campo, valor));
  }
  return celdas;
}

/**
 * Datos de cada fila: las respuestas de la encuesta (con edad y antigüedades recalculadas a hoy) o, si el
 * trabajador aún no la envía, solo lo que su perfil ya tiene (documento, nombre, cargo…).
 */
export function filasMatriz(
  esquema: EsquemaFormato,
  trabajadores: readonly TrabajadorConPerfil[],
  respuestas: ReadonlyMap<string, DatosFormato>,
  empresa: string,
  hoy: string,
): Readonly<Record<string, ValorCampo>>[] {
  return trabajadores.map((t) => {
    const respuesta = respuestas.get(t.id);
    const datos: Record<string, ValorCampo> = respuesta
      ? { ...respuesta }
      : { ...calcularPrellenado(esquema, { ...t.perfil, nombre: t.nombre, cedula: t.cedula, cargo: t.cargo, empresa, hoy }).valores };
    return { ...datos, ...calcularCampos(esquema, datos, hoy) };
  });
}

// ── Escritura del XML ────────────────────────────────────────────────────────────────────────────────────────

// Caracteres que XML 1.0 no admite (se quitan) y escape de los especiales.
const INVALIDOS_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;
const escaparXml = (v: string) =>
  v.replaceAll(INVALIDOS_XML, '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

const CELDA = /<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>[\s\S]*?<\/c>)/g;
const FILA = /<row r="(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;

function estiloDe(atributos: string): string {
  return /\ss="(\d+)"/.exec(atributos)?.[1] ?? '';
}

function xmlCelda(ref: string, estilo: string, celda: CeldaMatriz): string {
  const s = estilo ? ` s="${estilo}"` : '';
  return celda.tipo === 'numero'
    ? `<c r="${ref}"${s}><v>${celda.valor}</v></c>`
    : `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escaparXml(celda.valor)}</t></is></c>`;
}

/** Celdas existentes de una fila (columna → {xml, estilo}). */
function celdasXml(contenido: string): Map<string, { xml: string; estilo: string }> {
  const mapa = new Map<string, { xml: string; estilo: string }>();
  for (const m of contenido.matchAll(CELDA)) mapa.set(m[1] ?? '', { xml: m[0], estilo: estiloDe(m[2] ?? '') });
  return mapa;
}

function reescribirFila(
  numero: number,
  atributos: string,
  existentes: Map<string, { xml: string; estilo: string }>,
  estilosBase: Map<string, { xml: string; estilo: string }>,
  celdas: Map<string, CeldaMatriz>,
): string {
  const salida = new Map<string, string>();
  for (const [col, { xml }] of existentes) salida.set(col, xml);
  for (const [col, celda] of celdas) {
    const estilo = existentes.get(col)?.estilo ?? estilosBase.get(col)?.estilo ?? '';
    salida.set(col, xmlCelda(`${col}${numero}`, estilo, celda));
  }
  const ordenadas = [...salida.entries()].sort(([a], [b]) => columnaANumero(a) - columnaANumero(b)).map(([, xml]) => xml);
  return `<row r="${numero}"${atributos}>${ordenadas.join('')}</row>`;
}

/** Llena la plantilla: `filas[i]` va en la fila 6 + i. Devuelve el .xlsx. */
export function generarMatrizXlsx(
  plantilla: Uint8Array,
  esquema: EsquemaFormato,
  filas: readonly Readonly<Record<string, ValorCampo>>[],
): Uint8Array {
  const archivos = unzipSync(plantilla);
  const hoja = archivos[HOJA_MATRIZ];
  if (!hoja) throw new Error('Plantilla SST-FOR-011 sin la hoja de la matriz');
  let xml = strFromU8(hoja);

  const celdasPorFila = new Map(filas.map((datos, i) => [PRIMERA_FILA_DATOS + i, celdasDeFila(esquema, datos)]));
  let estilosBase = new Map<string, { xml: string; estilo: string }>();
  let ultima = 0;
  xml = xml.replaceAll(FILA, (completa, numeroTexto: string, atributos: string, contenido: string | undefined) => {
    const numero = Number(numeroTexto);
    ultima = Math.max(ultima, numero);
    const existentes = celdasXml(contenido ?? '');
    if (numero === PRIMERA_FILA_DATOS) estilosBase = existentes;
    const celdas = celdasPorFila.get(numero);
    if (!celdas) return completa;
    celdasPorFila.delete(numero);
    return reescribirFila(numero, atributos, existentes, estilosBase, celdas);
  });

  // Más trabajadores que filas con formato en la plantilla: filas nuevas con los estilos de la primera.
  if (celdasPorFila.size > 0) {
    const nuevas = [...celdasPorFila.entries()]
      .sort(([a], [b]) => a - b)
      .map(([numero, celdas]) => reescribirFila(numero, '', new Map(), estilosBase, celdas));
    // Con función: en un texto de reemplazo, un `$&` o `$$` escrito en una respuesta se interpretaría y dañaría la hoja.
    xml = xml.replace('</sheetData>', () => `${nuevas.join('')}</sheetData>`);
    const ultimaFila = Math.max(ultima, ...celdasPorFila.keys());
    xml = xml.replace(
      /<dimension ref="([A-Z]+\d+):([A-Z]+)\d+"\/>/,
      (_, desde: string, columna: string) => `<dimension ref="${desde}:${columna}${ultimaFila}"/>`,
    );
  }

  archivos[HOJA_MATRIZ] = strToU8(xml);
  return zipSync(archivos, { level: 6 });
}
