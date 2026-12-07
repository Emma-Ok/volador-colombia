/**
 * CSV sin dependencias.
 *
 * - Lectura (importación): UTF-8 con o sin BOM, separador `,` o `;` (el de Excel en español), comillas dobles
 *   con `""` escapadas, saltos de línea CRLF o LF y campos entre comillas con saltos de línea.
 * - Escritura (exportación): lo que abre bien Excel en español: BOM UTF-8, separador `;` y CRLF.
 */

export const BOM = '﻿';

/** Una fila leída con el número de línea del archivo donde empieza (1 = primera línea). */
export interface FilaCsv {
  readonly linea: number;
  readonly campos: readonly string[];
}

/** Separador de la primera línea: el que aparece más fuera de comillas (`;` gana el empate, como Excel es-CO). */
export function detectarSeparador(texto: string): ';' | ',' {
  let comas = 0;
  let puntoYComa = 0;
  let enComillas = false;
  for (const ch of texto) {
    if (ch === '"') enComillas = !enComillas;
    else if (!enComillas && (ch === '\n' || ch === '\r')) break;
    else if (!enComillas && ch === ',') comas++;
    else if (!enComillas && ch === ';') puntoYComa++;
  }
  return comas > puntoYComa ? ',' : ';';
}

/** Estado del lector mientras recorre el texto. */
interface Lector {
  readonly filas: FilaCsv[];
  campos: string[];
  campo: string;
  enComillas: boolean;
  linea: number;
  inicioFila: number;
}

function cerrarFila(l: Lector): void {
  l.campos.push(l.campo);
  if (l.campos.some((c) => c.trim() !== '')) l.filas.push({ linea: l.inicioFila, campos: l.campos });
  l.campos = [];
  l.campo = '';
}

/** Dentro de comillas: `""` es una comilla, `"` cierra y lo demás (saltos incluidos) es del campo. */
function leerEnComillas(l: Lector, texto: string, i: number): number {
  const ch = texto.charAt(i);
  if (ch === '"' && texto[i + 1] === '"') {
    l.campo += '"';
    return i + 2;
  }
  if (ch === '"') {
    l.enComillas = false;
    return i + 1;
  }
  if (ch === '\n') l.linea++;
  l.campo += ch;
  return i + 1;
}

/** Fuera de comillas: abre comillas al inicio del campo, separa campos o cierra la fila (CRLF, LF o CR). */
function leerFuera(l: Lector, texto: string, i: number, separador: string): number {
  const ch = texto.charAt(i);
  if (ch === '"' && l.campo === '') {
    l.enComillas = true;
    return i + 1;
  }
  if (ch === separador) {
    l.campos.push(l.campo);
    l.campo = '';
    return i + 1;
  }
  if (ch !== '\r' && ch !== '\n') {
    l.campo += ch;
    return i + 1;
  }
  cerrarFila(l);
  l.linea++;
  l.inicioFila = l.linea;
  return ch === '\r' && texto[i + 1] === '\n' ? i + 2 : i + 1;
}

/** Lee el CSV completo. Las líneas en blanco se omiten (conservan su número para los mensajes de error). */
export function leerCsv(entrada: string): FilaCsv[] {
  const texto = entrada.startsWith(BOM) ? entrada.slice(1) : entrada;
  const separador = detectarSeparador(texto);
  const l: Lector = { filas: [], campos: [], campo: '', enComillas: false, linea: 1, inicioFila: 1 };
  let i = 0;
  while (i < texto.length) i = l.enComillas ? leerEnComillas(l, texto, i) : leerFuera(l, texto, i, separador);
  if (l.campo !== '' || l.campos.length > 0) cerrarFila(l);
  return l.filas;
}

export type ValorCsv = string | number | boolean | null | undefined;

/**
 * Escapa un valor para Excel: comillas si lleva `;`, comillas o saltos de línea. Un texto que empieza por
 * `= + - @` (o tabulador / retorno) se prefija con `'` para que Excel no lo ejecute como fórmula (inyección CSV).
 */
export function celdaCsv(valor: ValorCsv): string {
  if (valor === null || valor === undefined) return '';
  const siNo = valor === true ? 'Sí' : 'No';
  let texto = typeof valor === 'boolean' ? siNo : String(valor);
  if (typeof valor === 'string' && /^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return /[";\r\n]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
}

/** CSV listo para descargar: BOM + filas separadas por `;` y CRLF. */
export function escribirCsv(encabezado: readonly string[], filas: readonly (readonly ValorCsv[])[]): string {
  const lineas = [encabezado, ...filas].map((fila) => fila.map(celdaCsv).join(';'));
  return `${BOM}${lineas.join('\r\n')}\r\n`;
}
